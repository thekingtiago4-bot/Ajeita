import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  type BookingStatus,
  calculatePrice,
  canClientSkip,
  canProDecline,
  type CreateRecurringPlanInput,
  DEFAULT_FEE_POLICY,
  formatSaoPaulo,
  isOccurrence,
  MIN_LEAD_TIME_MS,
  occurrencesBetween,
  RECURRING_HORIZON_DAYS,
  RECURRING_PREVIEW_COUNT,
  recurrenceLabel,
  recurringActionsFor,
  type RecurringOccurrenceDto,
  type RecurringPlanDto,
} from '@ajeita/shared';
import { type Prisma } from '@ajeita/db';
import { AppError } from '../../common/app-error.js';
import { ENV, type Env } from '../../config/env.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { BookingsService } from '../orders/bookings.service.js';
import { approvedProfessional } from '../orders/pro-guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

type Tx = Prisma.TransactionClient;
type Role = 'CLIENT' | 'PROFESSIONAL';

const DAY_MS = 86_400_000;
const SWEEP_MS = 10 * 60_000;
/** Bookings of a plan that still hold a slot (not cancelled or finished badly). */
const OPEN: BookingStatus[] = ['PENDING_PAYMENT', 'CONFIRMED', 'EN_ROUTE', 'IN_PROGRESS'];

const notFound = () =>
  new AppError('PLAN_NOT_FOUND', 'Plano não encontrado.', HttpStatus.NOT_FOUND);
const notActive = () =>
  new AppError('PLAN_NOT_ACTIVE', 'Este plano não está ativo.', HttpStatus.CONFLICT);

const PLAN_SELECT = {
  id: true,
  clientId: true,
  professionalId: true,
  categoryId: true,
  addressId: true,
  packageId: true,
  sourceBookingId: true,
  title: true,
  frequency: true,
  anchorAt: true,
  durationMin: true,
  priceCents: true,
  status: true,
  createdAt: true,
  category: { select: { slug: true, name: true, icon: true, commissionBps: true } },
  address: { select: { street: true, number: true, district: true } },
  client: { select: { name: true } },
  professional: {
    select: {
      id: true,
      userId: true,
      displayName: true,
      status: true,
      proPlanUntil: true,
      user: { select: { avatarUrl: true, status: true, deletedAt: true } },
    },
  },
} satisfies Prisma.RecurringPlanSelect;

/**
 * Recurring plans (PRODUCT §14, DEC-029/036). A plan creates ordinary bookings for the next 14 days;
 * each one keeps its own payment, cancellation and review. Dates are generated on a timer, on every
 * read of the plan and right after create/resume, so a missed tick never loses a date. Generation is
 * serialized per plan (advisory lock) and the unique (plan, start) index makes it idempotent.
 */
@Injectable()
export class RecurringService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('RecurringService');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    if (this.env.NODE_ENV === 'test') return; // tests call generate(id, now)
    this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async sweep(): Promise<void> {
    try {
      const plans = await this.prisma.db.recurringPlan.findMany({
        where: { status: 'ACTIVE' },
        select: { id: true },
        take: 500,
      });
      for (const p of plans) await this.generate(p.id);
    } catch (e) {
      this.logger.error({ err: e }, 'recurring sweep failed');
    }
  }

  private async load(id: string) {
    return this.prisma.db.recurringPlan.findUnique({ where: { id }, select: PLAN_SELECT });
  }

  private roleOf(p: { clientId: string; professional: { userId: string } }, userId: string): Role {
    if (p.clientId === userId) return 'CLIENT';
    if (p.professional.userId === userId) return 'PROFESSIONAL';
    throw notFound(); // IDOR: indistinguishable from "does not exist"
  }

  private async mine(userId: string, id: string, role: Role) {
    const p = await this.load(id);
    if (!p || this.roleOf(p, userId) !== role) throw notFound();
    return p;
  }

  private hint(p: { id: string; clientId: string; professional: { userId: string } }): void {
    this.realtime.emitToUser(p.clientId, 'recurring.updated', { planId: p.id });
    this.realtime.emitToUser(p.professional.userId, 'recurring.updated', { planId: p.id });
  }

  // ───── Create ─────

  async create(clientId: string, input: CreateRecurringPlanInput): Promise<RecurringPlanDto> {
    const db = this.prisma.db;
    const b = await db.booking.findUnique({
      where: { id: input.bookingId },
      select: {
        id: true,
        clientId: true,
        professionalId: true,
        categoryId: true,
        addressId: true,
        packageId: true,
        status: true,
        mode: true,
        scheduledStart: true,
        priceCents: true,
        recurringPlanId: true,
        request: { select: { title: true } },
        package: { select: { title: true, durationMin: true } },
        category: { select: { name: true } },
        professional: {
          select: { status: true, user: { select: { status: true, deletedAt: true } } },
        },
      },
    });
    if (!b || b.clientId !== clientId)
      throw new AppError('BOOKING_NOT_FOUND', 'Agendamento não encontrado.', HttpStatus.NOT_FOUND);
    if (
      b.status !== 'COMPLETED' ||
      b.mode !== 'SCHEDULED' ||
      !b.addressId ||
      !b.scheduledStart ||
      b.recurringPlanId
    )
      throw new AppError(
        'PLAN_NOT_ALLOWED',
        'Só dá para repetir um serviço agendado que já foi concluído.',
        HttpStatus.CONFLICT,
      );
    const pro = b.professional;
    if (pro.status !== 'APPROVED' || pro.user.status !== 'ACTIVE' || pro.user.deletedAt)
      throw new AppError(
        'PRO_UNAVAILABLE',
        'Este profissional não está recebendo novos clientes.',
        HttpStatus.CONFLICT,
      );
    const { addressId, scheduledStart } = b;
    const id = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'plans:' + clientId}))`;
      const open = await tx.recurringPlan.count({
        where: {
          OR: [
            { sourceBookingId: b.id },
            {
              clientId,
              professionalId: b.professionalId,
              categoryId: b.categoryId,
              status: { in: ['ACTIVE', 'PAUSED'] },
            },
          ],
        },
      });
      if (open > 0)
        throw new AppError(
          'PLAN_ALREADY_EXISTS',
          'Você já tem um plano com este profissional para este serviço.',
          HttpStatus.CONFLICT,
        );
      const plan = await tx.recurringPlan.create({
        data: {
          clientId,
          professionalId: b.professionalId,
          categoryId: b.categoryId,
          addressId,
          packageId: b.packageId,
          sourceBookingId: b.id,
          title: b.request?.title ?? b.package?.title ?? b.category.name,
          frequency: input.frequency,
          anchorAt: scheduledStart,
          durationMin: b.package?.durationMin ?? 120,
          priceCents: b.priceCents,
        },
        select: { id: true },
      });
      return plan.id;
    });
    await this.generate(id);
    const p = await this.load(id);
    if (p) {
      await this.notifications.notify(
        p.professional.userId,
        {
          type: 'RECURRING_PLAN_CREATED',
          clientName: p.client.name?.split(' ')[0] ?? 'Um cliente',
          label: recurrenceLabel({ frequency: p.frequency, anchor: p.anchorAt }),
        },
        { screen: 'recurring', id },
      );
      this.hint(p);
    }
    return this.get(clientId, id);
  }

  // ───── Generation ─────

  /** Creates the missing bookings of the next 14 days. Idempotent; returns how many it created. */
  async generate(planId: string, now = new Date()): Promise<number> {
    const created: Array<{ id: string; start: Date }> = [];
    const busy: Date[] = [];
    const plan = await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'plan:' + planId}))`;
      const p = await tx.recurringPlan.findUnique({
        where: { id: planId },
        select: {
          ...PLAN_SELECT,
          skips: { select: { start: true } },
          occurrences: { select: { scheduledStart: true } },
        },
      });
      if (!p || p.status !== 'ACTIVE') return null;
      const pro = p.professional;
      if (pro.status !== 'APPROVED' || pro.user.status !== 'ACTIVE' || pro.user.deletedAt) return p;
      const taken = new Set([
        ...p.skips.map((s) => s.start.getTime()),
        ...p.occurrences.map((o) => o.scheduledStart?.getTime() ?? 0),
      ]);
      const dates = occurrencesBetween(
        { frequency: p.frequency, anchor: p.anchorAt },
        new Date(now.getTime() + MIN_LEAD_TIME_MS),
        new Date(now.getTime() + RECURRING_HORIZON_DAYS * DAY_MS),
      ).filter((d) => !taken.has(d.getTime()));
      if (dates.length === 0) return p;
      // Same lock as direct package bookings: no double booking of the professional.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'pro:' + p.professionalId}))`;
      for (const start of dates) {
        if (await this.clashes(tx, p.professionalId, start, p.durationMin)) {
          await tx.recurringSkip.create({ data: { planId, start, by: 'SYSTEM' } });
          busy.push(start);
          continue;
        }
        const id = await this.bookings.insertBooking(tx, {
          clientId: p.clientId,
          professionalId: p.professionalId,
          categoryId: p.categoryId,
          requestId: null,
          proposalId: null,
          packageId: p.packageId,
          addressId: p.addressId,
          locationFromRequest: false,
          scheduledStart: start,
          serviceCents: p.priceCents,
          proPlan: !!pro.proPlanUntil && pro.proPlanUntil > now,
          recurringPlanId: p.id,
        });
        created.push({ id, start });
      }
      return p;
    });
    if (!plan) return 0;
    for (const c of created) {
      await this.notifications.notify(
        plan.clientId,
        {
          type: 'RECURRING_OCCURRENCE_CREATED',
          title: plan.title,
          when: formatSaoPaulo(c.start.toISOString()),
        },
        { screen: 'booking', id: c.id },
      );
      this.realtime.emitToUser(plan.clientId, 'booking.updated', { bookingId: c.id });
      this.realtime.emitToUser(plan.professional.userId, 'booking.updated', { bookingId: c.id });
    }
    for (const start of busy)
      await this.notifications.notify(
        plan.clientId,
        {
          type: 'RECURRING_DATE_UNAVAILABLE',
          proName: plan.professional.displayName,
          when: formatSaoPaulo(start.toISOString()),
          reason: 'busy',
        },
        { screen: 'category', slug: plan.category.slug },
      );
    if (created.length || busy.length) this.hint(plan);
    return created.length;
  }

  private async clashes(tx: Tx, professionalId: string, start: Date, durationMin: number) {
    const end = new Date(start.getTime() + durationMin * 60_000);
    const [row] = await tx.$queryRaw<Array<{ n: bigint }>>`
      SELECT count(*) AS n FROM bookings b
      LEFT JOIN service_packages sp ON sp.id = b.package_id
      WHERE b.professional_id = ${professionalId}::uuid
        AND b.status IN ('PENDING_PAYMENT', 'CONFIRMED', 'EN_ROUTE', 'IN_PROGRESS')
        AND b.scheduled_start < ${end}
        AND b.scheduled_start + make_interval(mins => COALESCE(sp.duration_min, 120)) > ${start}`;
    return Number(row?.n ?? 0) > 0;
  }

  // ───── Read ─────

  async get(userId: string, id: string): Promise<RecurringPlanDto> {
    const first = await this.load(id);
    if (!first) throw notFound();
    this.roleOf(first, userId);
    if (first.status === 'ACTIVE') await this.generate(id);
    return this.toDto(userId, id);
  }

  async list(userId: string, as: 'client' | 'pro'): Promise<RecurringPlanDto[]> {
    const where: Prisma.RecurringPlanWhereInput =
      as === 'client'
        ? { clientId: userId }
        : { professionalId: (await approvedProfessional(this.prisma, userId)).id };
    const rows = await this.prisma.db.recurringPlan.findMany({
      where,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 50,
      select: { id: true, status: true },
    });
    for (const r of rows) if (r.status === 'ACTIVE') await this.generate(r.id);
    return Promise.all(rows.map((r) => this.toDto(userId, r.id)));
  }

  private async toDto(userId: string, id: string, now = new Date()): Promise<RecurringPlanDto> {
    const p = await this.prisma.db.recurringPlan.findUnique({
      where: { id },
      select: {
        ...PLAN_SELECT,
        skips: { select: { start: true, by: true } },
        occurrences: {
          where: { scheduledStart: { gt: now } },
          select: { id: true, scheduledStart: true, status: true },
        },
      },
    });
    if (!p) throw notFound();
    const role = this.roleOf(p, userId);
    const rule = { frequency: p.frequency, anchor: p.anchorAt };
    const skips = new Map(p.skips.map((s) => [s.start.getTime(), s.by]));
    const booked = new Map(
      p.occurrences.flatMap((o) => (o.scheduledStart ? [[o.scheduledStart.getTime(), o]] : [])),
    );
    const active = p.status === 'ACTIVE';
    const far = new Date(now.getTime() + (p.frequency === 'MONTHLY' ? 200 : 90) * DAY_MS);
    // Paused or ended plans list only the dates that already exist as bookings.
    const starts = active
      ? occurrencesBetween(rule, now, far, RECURRING_PREVIEW_COUNT)
      : [...booked.values()]
          .filter((o) => OPEN.includes(o.status))
          .flatMap((o) => (o.scheduledStart ? [o.scheduledStart] : []))
          .sort((a, b) => a.getTime() - b.getTime());
    const upcoming = starts.map((start): RecurringOccurrenceDto => {
      const skip = skips.get(start.getTime());
      const b = booked.get(start.getTime()) ?? null;
      const state = skip
        ? skip === 'CLIENT'
          ? 'SKIPPED'
          : skip === 'PROFESSIONAL'
            ? 'DECLINED'
            : 'UNAVAILABLE'
        : b
          ? 'BOOKED'
          : 'PLANNED';
      const open = state === 'PLANNED' || (state === 'BOOKED' && b && OPEN.includes(b.status));
      return {
        start: start.toISOString(),
        state,
        bookingId: b?.id ?? null,
        bookingStatus: b?.status ?? null,
        canSkip:
          role === 'CLIENT' && active && !!open && canClientSkip(start, b?.status ?? null, now),
        canDecline:
          role === 'PROFESSIONAL' &&
          p.status !== 'CANCELLED' &&
          !!open &&
          canProDecline(start, b?.status ?? null, now),
      };
    });
    const price = calculatePrice(
      p.priceCents,
      { ...DEFAULT_FEE_POLICY, commissionBps: p.category.commissionBps },
      { proPlan: !!p.professional.proPlanUntil && p.professional.proPlanUntil > now },
    );
    return {
      id: p.id,
      status: p.status,
      frequency: p.frequency,
      label: recurrenceLabel(rule),
      title: p.title,
      category: { slug: p.category.slug, name: p.category.name, icon: p.category.icon },
      price: { serviceCents: price.serviceCents, totalCents: price.totalCents },
      addressLabel: role === 'CLIENT' ? `${p.address.street}, ${p.address.number}` : null,
      district: p.address.district,
      professional: {
        id: p.professional.id,
        displayName: p.professional.displayName,
        avatarUrl: p.professional.user.avatarUrl,
      },
      client: { firstName: p.client.name?.split(' ')[0] ?? 'Cliente' },
      viewerRole: role,
      sourceBookingId: p.sourceBookingId,
      createdAt: p.createdAt.toISOString(),
      upcoming,
      allowedActions: recurringActionsFor(p.status, role),
    };
  }

  // ───── Client: pause, resume, cancel, skip a date ─────

  /**
   * Cancels the plan's future bookings that are still unpaid (free: nothing was charged) and detaches
   * them, so the same dates can be generated again if the plan is resumed.
   */
  private async dropUnpaid(tx: Tx, planId: string, actorId: string): Promise<void> {
    const rows = await tx.booking.findMany({
      where: {
        recurringPlanId: planId,
        status: 'PENDING_PAYMENT',
        scheduledStart: { gt: new Date() },
      },
      select: { id: true },
    });
    for (const r of rows) {
      await this.bookings.transition(tx, r.id, 'PENDING_PAYMENT', 'CANCELLED', 'CLIENT', actorId, {
        cancelledBy: 'CLIENT',
        cancellationFeeCents: 0,
      });
      await tx.booking.update({ where: { id: r.id }, data: { recurringPlanId: null } });
    }
  }

  private async changed(
    p: NonNullable<Awaited<ReturnType<RecurringService['load']>>>,
    by: Role,
    change: 'PAUSED' | 'RESUMED' | 'CANCELLED',
  ) {
    await this.notifications.notify(
      by === 'CLIENT' ? p.professional.userId : p.clientId,
      {
        type: 'RECURRING_PLAN_CHANGED',
        by: by === 'CLIENT' ? 'cliente' : 'profissional',
        change,
        title: p.title,
      },
      { screen: 'recurring', id: p.id },
    );
    this.hint(p);
  }

  async pause(clientId: string, id: string): Promise<RecurringPlanDto> {
    const p = await this.mine(clientId, id, 'CLIENT');
    await this.prisma.db.$transaction(async (tx) => {
      const res = await tx.recurringPlan.updateMany({
        where: { id, status: 'ACTIVE' },
        data: { status: 'PAUSED' },
      });
      if (res.count !== 1) throw notActive();
      await this.dropUnpaid(tx, id, clientId);
    });
    await this.changed(p, 'CLIENT', 'PAUSED');
    return this.get(clientId, id);
  }

  async resume(clientId: string, id: string): Promise<RecurringPlanDto> {
    const p = await this.mine(clientId, id, 'CLIENT');
    const res = await this.prisma.db.recurringPlan.updateMany({
      where: { id, status: 'PAUSED' },
      data: { status: 'ACTIVE' },
    });
    if (res.count !== 1)
      throw new AppError('PLAN_NOT_PAUSED', 'Este plano não está pausado.', HttpStatus.CONFLICT);
    await this.generate(id);
    await this.changed(p, 'CLIENT', 'RESUMED');
    return this.get(clientId, id);
  }

  async cancel(clientId: string, id: string): Promise<RecurringPlanDto> {
    const p = await this.mine(clientId, id, 'CLIENT');
    await this.prisma.db.$transaction(async (tx) => {
      const res = await tx.recurringPlan.updateMany({
        where: { id, status: { in: ['ACTIVE', 'PAUSED'] } },
        data: { status: 'CANCELLED', endedBy: 'CLIENT', endedAt: new Date() },
      });
      if (res.count !== 1) throw notActive();
      await this.dropUnpaid(tx, id, clientId);
    });
    await this.changed(p, 'CLIENT', 'CANCELLED');
    return this.get(clientId, id);
  }

  private parseStart(
    p: { frequency: RecurringPlanDto['frequency']; anchorAt: Date },
    iso: string,
  ): Date {
    const start = new Date(iso);
    if (
      start.getTime() <= Date.now() ||
      !isOccurrence({ frequency: p.frequency, anchor: p.anchorAt }, start)
    )
      throw new AppError(
        'NOT_AN_OCCURRENCE',
        'Esta data não faz parte do plano.',
        HttpStatus.BAD_REQUEST,
      );
    return start;
  }

  async skip(clientId: string, id: string, startIso: string): Promise<RecurringPlanDto> {
    const p = await this.mine(clientId, id, 'CLIENT');
    if (p.status !== 'ACTIVE') throw notActive();
    const start = this.parseStart(p, startIso);
    const cancelled = await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'plan:' + id}))`;
      if (await tx.recurringSkip.findUnique({ where: { planId_start: { planId: id, start } } }))
        return null; // repeated tap: already skipped
      const b = await tx.booking.findFirst({
        where: { recurringPlanId: id, scheduledStart: start },
        select: { id: true, status: true },
      });
      if (b && b.status !== 'PENDING_PAYMENT' && b.status !== 'CANCELLED')
        throw new AppError(
          'OCCURRENCE_ALREADY_PAID',
          'Esta data já foi paga. Para desistir, cancele pelo agendamento.',
          HttpStatus.CONFLICT,
        );
      if (b?.status === 'PENDING_PAYMENT')
        await this.bookings.transition(
          tx,
          b.id,
          'PENDING_PAYMENT',
          'CANCELLED',
          'CLIENT',
          clientId,
          {
            cancelledBy: 'CLIENT',
            cancellationFeeCents: 0,
          },
        );
      await tx.recurringSkip.create({ data: { planId: id, start, by: 'CLIENT' } });
      return b?.status === 'PENDING_PAYMENT' ? b.id : null;
    });
    if (cancelled) await this.bookings.announce(cancelled, 'CANCELLED', 'CLIENT');
    this.hint(p);
    return this.get(clientId, id);
  }

  // ───── Professional: decline a date, end the plan (7 days' notice) ─────

  /**
   * Cancels a plan booking on the professional's side, fee-free for the client. An unpaid booking can
   * only be cancelled by the client or the system (state machine), so the plan cancels it as SYSTEM;
   * `cancelledBy` still records that the professional caused it.
   */
  private async cancelByPro(tx: Tx, bookingId: string, from: BookingStatus, userId: string) {
    const unpaid = from === 'PENDING_PAYMENT';
    await this.bookings.transition(
      tx,
      bookingId,
      from,
      'CANCELLED',
      unpaid ? 'SYSTEM' : 'PROFESSIONAL',
      unpaid ? null : userId,
      { cancelledBy: 'PROFESSIONAL', cancellationFeeCents: 0 },
    );
  }

  async decline(userId: string, id: string, startIso: string): Promise<RecurringPlanDto> {
    const p = await this.mine(userId, id, 'PROFESSIONAL');
    if (p.status === 'CANCELLED') throw notActive();
    const start = this.parseStart(p, startIso);
    const cancelled = await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'plan:' + id}))`;
      if (await tx.recurringSkip.findUnique({ where: { planId_start: { planId: id, start } } }))
        throw new AppError(
          'ALREADY_SKIPPED',
          'Esta data já está fora do plano.',
          HttpStatus.CONFLICT,
        );
      const b = await tx.booking.findFirst({
        where: { recurringPlanId: id, scheduledStart: start },
        select: { id: true, status: true },
      });
      const status = b && b.status !== 'CANCELLED' ? b.status : null;
      if (!canProDecline(start, status))
        throw new AppError(
          'DECLINE_TOO_LATE',
          'Recuse com pelo menos 7 dias de antecedência. Para depois disso, fale com o cliente pelo chat.',
          HttpStatus.CONFLICT,
        );
      if (b && status) await this.cancelByPro(tx, b.id, status, userId);
      await tx.recurringSkip.create({ data: { planId: id, start, by: 'PROFESSIONAL' } });
      return b && status ? b.id : null;
    });
    await this.notifications.notify(
      p.clientId,
      {
        type: 'RECURRING_DATE_UNAVAILABLE',
        proName: p.professional.displayName,
        when: formatSaoPaulo(start.toISOString()),
        reason: 'declined',
      },
      { screen: 'category', slug: p.category.slug },
    );
    if (cancelled) {
      this.realtime.emitToUser(p.clientId, 'booking.updated', { bookingId: cancelled });
      this.realtime.emitToUser(p.professional.userId, 'booking.updated', {
        bookingId: cancelled,
      });
    }
    this.hint(p);
    return this.get(userId, id);
  }

  /** Ends the plan: bookings 7+ days ahead are cancelled; nearer ones stay (already promised). */
  async end(userId: string, id: string): Promise<RecurringPlanDto> {
    const p = await this.mine(userId, id, 'PROFESSIONAL');
    const now = new Date();
    await this.prisma.db.$transaction(async (tx) => {
      const res = await tx.recurringPlan.updateMany({
        where: { id, status: { in: ['ACTIVE', 'PAUSED'] } },
        data: { status: 'CANCELLED', endedBy: 'PROFESSIONAL', endedAt: now },
      });
      if (res.count !== 1) throw notActive();
      const rows = await tx.booking.findMany({
        where: {
          recurringPlanId: id,
          status: { in: ['PENDING_PAYMENT', 'CONFIRMED'] },
          scheduledStart: { gt: now },
        },
        select: { id: true, status: true, scheduledStart: true },
      });
      for (const r of rows)
        if (r.scheduledStart && canProDecline(r.scheduledStart, r.status, now))
          await this.cancelByPro(tx, r.id, r.status, userId);
    });
    await this.changed(p, 'PROFESSIONAL', 'CANCELLED');
    return this.get(userId, id);
  }
}
