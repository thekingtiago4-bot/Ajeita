import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  assertTransition,
  type BookingAction,
  type BookingActor,
  bookingActionsFor,
  type BookingDto,
  type BookingStatus,
  calculateCancellationFee,
  calculatePrice,
  cancelStages,
  canCancelStaged,
  isLiveStage,
  STAGE_AUTO_RELEASE_MS,
  BOOKING_AUTO_RELEASE_MS,
  type PaymentMethodInput,
  type StageInput,
  createPackageBookingSchema,
  DEFAULT_FEE_POLICY,
  fitsAvailability,
  formatSaoPaulo,
  InvalidTransitionError,
  MIN_LEAD_TIME_MS,
  PRO_STATUS_ACTIONS,
  recurrenceLabel,
} from '@ajeita/shared';
import { Prisma } from '@ajeita/db';
import { type z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { ENV, type Env } from '../../config/env.js';
import { ConversationsService } from '../conversations/conversations.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { toMultiDayDto } from './multiday.mapper.js';
import { approvedProfessional } from './pro-guard.js';

type Tx = Prisma.TransactionClient;
type CreatePackageBooking = z.output<typeof createPackageBookingSchema>;

export interface InsertBooking {
  clientId: string;
  professionalId: string;
  categoryId: string;
  requestId: string | null;
  proposalId: string | null;
  packageId: string | null;
  addressId: string | null;
  /** true: copy the point from the request; false: from the address. */
  locationFromRequest: boolean;
  scheduledStart: Date;
  serviceCents: number;
  proPlan: boolean;
  /** Urgent dispatch (DEC-034): mode and optional tow destination. */
  mode?: 'SCHEDULED' | 'URGENT';
  destination?: { lat: number; lng: number } | null;
  /** Occurrence of a recurring plan (DEC-036). */
  recurringPlanId?: string | null;
}

/** Shape of service_requests.answers for urgent calls (written by DispatchService). */
export interface UrgentAnswers {
  urgent: {
    pickup: { lat: number; lng: number };
    pickupLabel: string;
    destination: { lat: number; lng: number } | null;
    destinationLabel: string | null;
    tripM: number | null;
    note: string | null;
    method: 'PIX' | 'CARD';
    quote: { estimateCents: number; minCents: number; maxCents: number };
  };
}

export function urgentAnswers(answers: unknown): UrgentAnswers['urgent'] | null {
  const u = (answers as Partial<UrgentAnswers> | null)?.urgent;
  return u && typeof u === 'object' && typeof u.pickupLabel === 'string' ? u : null;
}

const notFound = () =>
  new AppError('BOOKING_NOT_FOUND', 'Agendamento não encontrado.', HttpStatus.NOT_FOUND);
/** Multi-day bookings move by stage (DEC-037): the one-visit endpoints refuse them. */
export const stagedOnly = () =>
  new AppError(
    'STAGED_BOOKING',
    'Este serviço é feito por etapas: use as ações de cada etapa.',
    HttpStatus.CONFLICT,
  );
/** Statuses in which the professional may see the full address (paid and not finished). */
const ADDRESS_VISIBLE_TO_PRO: BookingStatus[] = [
  'CONFIRMED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'AWAITING_CONFIRMATION',
];

@Injectable()
export class BookingsService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('BookingsService');
  /** What a capture changed, from the payment transaction to the post-commit side effects. */
  private readonly captured = new Map<
    string,
    { status: BookingStatus; changed: boolean; stages: string[] }
  >();

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly conversations: ConversationsService,
    private readonly realtime: RealtimeGateway,
    private readonly payments: PaymentsService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private sweeper: NodeJS.Timeout | null = null;

  onModuleDestroy(): void {
    if (this.sweeper) clearInterval(this.sweeper);
  }

  /**
   * Releases money that is due even if nobody opens the booking (DEC-039): one-visit bookings and
   * stages delivered 48 h ago without a dispute. Idempotent (locks + status checks inside).
   */
  async sweepDue(now = new Date()): Promise<number> {
    const bookingCutoff = new Date(now.getTime() - BOOKING_AUTO_RELEASE_MS);
    const stageCutoff = new Date(now.getTime() - STAGE_AUTO_RELEASE_MS);
    const [single, staged] = await Promise.all([
      this.prisma.db.booking.findMany({
        where: {
          workDays: null,
          status: 'AWAITING_CONFIRMATION',
          deliveredAt: { lte: bookingCutoff },
        },
        select: { id: true },
        take: 200,
      }),
      this.prisma.db.bookingStage.findMany({
        where: { status: 'AWAITING_CONFIRMATION', deliveredAt: { lte: stageCutoff } },
        distinct: ['bookingId'],
        select: { bookingId: true },
        take: 200,
      }),
    ]);
    for (const b of single) await this.autoComplete(b.id);
    for (const s of staged) await this.releaseDue(s.bookingId);
    return single.length + staged.length;
  }

  /** A captured payment confirms the booking or marks its stages paid (DEC-038). */
  onModuleInit(): void {
    if (this.env.NODE_ENV !== 'test') {
      this.sweeper = setInterval(() => {
        this.sweepDue().catch((e: unknown) => this.log.error(`release sweep failed: ${String(e)}`));
      }, 60_000);
      this.sweeper.unref();
    }
    this.payments.registerCaptureHandler({
      inTx: async (tx, p) => {
        const b = await tx.booking.findUniqueOrThrow({
          where: { id: p.bookingId },
          select: { status: true, workDays: true },
        });
        if (p.stageIds.length === 0) {
          if (b.status !== 'PENDING_PAYMENT' || b.workDays !== null) return false;
          await this.transition(tx, p.bookingId, 'PENDING_PAYMENT', 'CONFIRMED', 'SYSTEM', null, {
            acceptedAt: new Date(),
          });
          this.captured.set(p.id, { status: 'CONFIRMED', changed: true, stages: [] });
          return true;
        }
        if (!['PENDING_PAYMENT', 'CONFIRMED', 'IN_PROGRESS'].includes(b.status)) return false;
        const waiting = await tx.bookingStage.count({
          where: { id: { in: p.stageIds }, bookingId: p.bookingId, status: 'PENDING_PAYMENT' },
        });
        // A funded stage changed meanwhile (cancelled, already paid): the whole payment goes back.
        if (waiting !== p.stageIds.length) return false;
        await tx.bookingStage.updateMany({
          where: { id: { in: p.stageIds } },
          data: { status: 'PAID', paidAt: new Date() },
        });
        const titles = await tx.bookingStage.findMany({
          where: { id: { in: p.stageIds } },
          orderBy: { seq: 'asc' },
          select: { title: true },
        });
        const status = await this.syncStaged(tx, p.bookingId, 'SYSTEM', null);
        this.captured.set(p.id, {
          status,
          changed: status !== b.status,
          stages: titles.map((t) => t.title),
        });
        return true;
      },
      after: async (p) => {
        const c = this.captured.get(p.id);
        this.captured.delete(p.id);
        if (!c) return;
        if (c.changed) {
          await this.announce(p.bookingId, c.status, 'SYSTEM');
          return;
        }
        const b = await this.prisma.db.booking.findUnique({
          where: { id: p.bookingId },
          select: {
            clientId: true,
            client: { select: { name: true } },
            professional: { select: { userId: true } },
          },
        });
        if (!b) return;
        this.realtime.emitToUser(b.clientId, 'booking.updated', { bookingId: p.bookingId });
        this.realtime.emitToUser(b.professional.userId, 'booking.updated', {
          bookingId: p.bookingId,
        });
        await this.notifications.notify(
          b.professional.userId,
          {
            type: 'STAGE_PAID',
            clientName: b.client.name?.split(' ')[0] ?? 'O cliente',
            stage: c.stages[0] ?? '',
            all: c.stages.length > 1,
          },
          { screen: 'booking', id: p.bookingId },
        );
      },
    });
  }

  /** Side effects after a committed status change: realtime hints + notification for the other side. */
  async announce(
    id: string,
    status: BookingStatus,
    actor: 'CLIENT' | 'PROFESSIONAL' | 'SYSTEM',
  ): Promise<void> {
    const b = await this.prisma.db.booking.findUnique({
      where: { id },
      select: {
        clientId: true,
        scheduledStart: true,
        priceCents: true,
        commissionCents: true,
        request: { select: { title: true } },
        package: { select: { title: true } },
        category: { select: { name: true } },
        client: { select: { name: true } },
        professional: { select: { userId: true, displayName: true } },
      },
    });
    if (!b) return;
    const proUser = b.professional.userId;
    this.realtime.emitToUser(b.clientId, 'booking.updated', { bookingId: id });
    this.realtime.emitToUser(proUser, 'booking.updated', { bookingId: id });
    const link = { screen: 'booking', id } as const;
    const pro = b.professional.displayName;
    const title = b.request?.title ?? b.package?.title ?? b.category.name;
    switch (status) {
      case 'CONFIRMED': {
        await this.notifications.notify(
          proUser,
          {
            type: 'BOOKING_PAID',
            clientName: b.client.name?.split(' ')[0] ?? 'O cliente',
            when: b.scheduledStart ? formatSaoPaulo(b.scheduledStart.toISOString()) : 'hoje',
          },
          link,
        );
        const conv = await this.conversations.ensureForBooking(id);
        await this.conversations.system(
          conv,
          'Pagamento confirmado. A partir de agora, contatos e endereço estão liberados.',
        );
        return;
      }
      case 'EN_ROUTE':
        return this.notifications.notify(
          b.clientId,
          { type: 'BOOKING_EN_ROUTE', proName: pro },
          link,
        );
      case 'IN_PROGRESS':
        return this.notifications.notify(
          b.clientId,
          { type: 'BOOKING_IN_PROGRESS', proName: pro },
          link,
        );
      case 'AWAITING_CONFIRMATION':
        return this.notifications.notify(
          b.clientId,
          { type: 'BOOKING_AWAITING_CONFIRMATION', proName: pro },
          link,
        );
      case 'COMPLETED':
        return this.notifications.notify(
          proUser,
          { type: 'BOOKING_COMPLETED', netCents: b.priceCents - b.commissionCents },
          link,
        );
      case 'CANCELLED':
        return this.notifications.notify(
          actor === 'CLIENT' ? proUser : b.clientId,
          { type: 'BOOKING_CANCELLED', by: actor === 'CLIENT' ? 'cliente' : 'profissional', title },
          link,
        );
      default:
        return;
    }
  }

  /** Conversation for a booking (participants only); created on demand for package bookings. */
  async conversationFor(userId: string, id: string): Promise<{ id: string }> {
    const b = await this.load(id);
    if (!b) throw notFound();
    this.roleOf(b, userId);
    return { id: await this.conversations.ensureForBooking(id) };
  }

  /** Raw insert: Prisma cannot create rows with a required geography column (DEC-027). */
  async insertBooking(tx: Tx, b: InsertBooking): Promise<string> {
    const category = await tx.serviceCategory.findUniqueOrThrow({
      where: { id: b.categoryId },
      select: { commissionBps: true },
    });
    const price = calculatePrice(
      b.serviceCents,
      { ...DEFAULT_FEE_POLICY, commissionBps: category.commissionBps },
      { proPlan: b.proPlan },
    );
    const location = b.locationFromRequest
      ? Prisma.sql`(SELECT location FROM service_requests WHERE id = ${b.requestId}::uuid)`
      : Prisma.sql`(SELECT location FROM addresses WHERE id = ${b.addressId}::uuid)`;
    const mode = b.mode ?? 'SCHEDULED';
    const destination = b.destination
      ? Prisma.sql`ST_SetSRID(ST_MakePoint(${b.destination.lng}, ${b.destination.lat}), 4326)::geography`
      : Prisma.sql`NULL`;
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      INSERT INTO bookings (id, client_id, professional_id, category_id, mode, request_id, proposal_id, package_id,
        address_id, location, destination, scheduled_start, price_cents, client_fee_cents, commission_cents, status,
        recurring_plan_id, updated_at)
      VALUES (gen_random_uuid(), ${b.clientId}::uuid, ${b.professionalId}::uuid, ${b.categoryId}::uuid, ${mode}::"CategoryMode",
        ${b.requestId}::uuid, ${b.proposalId}::uuid, ${b.packageId}::uuid, ${b.addressId}::uuid, ${location}, ${destination},
        ${b.scheduledStart}, ${price.serviceCents}, ${price.clientFeeCents}, ${price.commissionCents}, 'PENDING_PAYMENT',
        ${b.recurringPlanId ?? null}::uuid, now())
      RETURNING id`;
    const id = rows[0]?.id;
    if (!id) throw new Error('booking insert returned no id');
    await tx.bookingEvent.create({
      data: {
        bookingId: id,
        fromStatus: null,
        toStatus: 'PENDING_PAYMENT',
        actorId: b.clientId,
        actorType: 'CLIENT',
      },
    });
    return id;
  }

  /** Direct hire of a fixed-price package (PRODUCT §4.3). */
  async createFromPackage(clientId: string, input: CreatePackageBooking): Promise<BookingDto> {
    const db = this.prisma.db;
    const pkg = await db.servicePackage.findFirst({
      where: {
        id: input.packageId,
        active: true,
        professional: { status: 'APPROVED', user: { status: 'ACTIVE', deletedAt: null } },
      },
      select: {
        id: true,
        categoryId: true,
        priceCents: true,
        durationMin: true,
        professionalId: true,
        professional: { select: { userId: true, proPlanUntil: true, availability: true } },
      },
    });
    if (!pkg) throw new AppError('PACKAGE_NOT_FOUND', 'Pacote indisponível.', HttpStatus.NOT_FOUND);
    if (pkg.professional.userId === clientId) {
      throw new AppError(
        'SELF_BOOKING',
        'Você não pode contratar o seu próprio pacote.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const start = new Date(input.scheduledStart);
    if (start.getTime() < Date.now() + MIN_LEAD_TIME_MS) {
      throw new AppError(
        'BOOKING_TOO_SOON',
        'Escolha um horário a partir de daqui a 2 horas.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!fitsAvailability(pkg.professional.availability, start, pkg.durationMin)) {
      throw new AppError(
        'BOOKING_OUTSIDE_AVAILABILITY',
        'Este horário não está na agenda do profissional.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const [coverage] = await db.$queryRaw<Array<{ ok: boolean | null }>>`
      SELECT ST_DWithin(a.location, p.base_location, p.service_radius_m) AS ok
      FROM addresses a, professional_profiles p
      WHERE a.id = ${input.addressId}::uuid AND a.user_id = ${clientId}::uuid AND p.id = ${pkg.professionalId}::uuid`;
    if (!coverage)
      throw new AppError('ADDRESS_NOT_FOUND', 'Endereço não encontrado.', HttpStatus.NOT_FOUND);
    if (!coverage.ok)
      throw new AppError(
        'OUT_OF_SERVICE_AREA',
        'Este profissional não atende o seu endereço.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );

    const id = await db.$transaction(async (tx) => {
      // Serialize per professional, then reject overlapping active bookings.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'pro:' + pkg.professionalId}))`;
      const end = new Date(start.getTime() + pkg.durationMin * 60_000);
      const [clash] = await tx.$queryRaw<Array<{ n: bigint }>>`
        SELECT count(*) AS n FROM bookings b
        LEFT JOIN service_packages sp ON sp.id = b.package_id
        WHERE b.professional_id = ${pkg.professionalId}::uuid
          AND b.status IN ('PENDING_PAYMENT', 'CONFIRMED', 'EN_ROUTE', 'IN_PROGRESS')
          AND b.scheduled_start < ${end}
          AND b.scheduled_start + make_interval(mins => COALESCE(sp.duration_min, 120)) > ${start}`;
      if (Number(clash?.n ?? 0) > 0) {
        throw new AppError(
          'BOOKING_SLOT_TAKEN',
          'Este horário acabou de ser reservado. Escolha outro.',
          HttpStatus.CONFLICT,
        );
      }
      return this.insertBooking(tx, {
        clientId,
        professionalId: pkg.professionalId,
        categoryId: pkg.categoryId,
        requestId: null,
        proposalId: null,
        packageId: pkg.id,
        addressId: input.addressId,
        locationFromRequest: false,
        scheduledStart: start,
        serviceCents: pkg.priceCents,
        proPlan: !!pkg.professional.proPlanUntil && pkg.professional.proPlanUntil > new Date(),
      });
    });
    return this.get(clientId, id);
  }

  async load(id: string) {
    return this.prisma.db.booking.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        mode: true,
        clientId: true,
        scheduledStart: true,
        acceptedAt: true,
        priceCents: true,
        clientFeeCents: true,
        commissionCents: true,
        cancellationFeeCents: true,
        cancelledBy: true,
        createdAt: true,
        priceCapCents: true,
        finalPriceAt: true,
        priceChangeCents: true,
        priceChangeReason: true,
        addressId: true,
        professionalId: true,
        workDays: true,
        stages: {
          orderBy: { seq: 'asc' },
          select: {
            id: true,
            seq: true,
            title: true,
            days: true,
            priceCents: true,
            clientFeeCents: true,
            commissionCents: true,
            status: true,
            changeOrderId: true,
            paidAt: true,
            startedAt: true,
            deliveredAt: true,
            refundedCents: true,
          },
        },
        payments: {
          where: {
            stageIds: { isEmpty: false },
            status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
          },
          select: { amountCents: true, refundedCents: true },
        },
        deliveredAt: true,
        sessions: {
          orderBy: { day: 'asc' },
          select: { day: true, checkInAt: true, checkOutAt: true },
        },
        changeOrders: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            status: true,
            description: true,
            deltaCents: true,
            extraDays: true,
            createdAt: true,
            answeredAt: true,
            targetStage: { select: { title: true } },
          },
        },
        recurringPlan: { select: { id: true, title: true, frequency: true, anchorAt: true } },
        planFromThis: { select: { id: true } },
        category: { select: { slug: true, name: true, icon: true, lateCancelFeeCents: true } },
        request: { select: { title: true, answers: true } },
        package: { select: { title: true } },
        address: {
          select: {
            street: true,
            number: true,
            complement: true,
            district: true,
            city: true,
            state: true,
          },
        },
        client: { select: { name: true } },
        professional: {
          select: {
            id: true,
            userId: true,
            displayName: true,
            verifiedAt: true,
            user: { select: { avatarUrl: true } },
          },
        },
        events: { orderBy: { at: 'asc' }, select: { toStatus: true, at: true } },
      },
    });
  }

  roleOf(
    b: NonNullable<Awaited<ReturnType<BookingsService['load']>>>,
    userId: string,
  ): 'CLIENT' | 'PROFESSIONAL' {
    if (b.clientId === userId) return 'CLIENT';
    if (b.professional.userId === userId) return 'PROFESSIONAL';
    throw notFound(); // IDOR: not a participant ⇒ indistinguishable from "does not exist"
  }

  /** Status actions plus the urgent price actions (DEC-035). */
  private actionsFor(
    b: NonNullable<Awaited<ReturnType<BookingsService['load']>>>,
    role: 'CLIENT' | 'PROFESSIONAL',
  ): BookingAction[] {
    const base = bookingActionsFor(b.status, role);
    // Multi-day: payment, progress and confirmation happen per stage; cancel stays here.
    if (b.workDays !== null) return canCancelStaged(b.status) ? ['CANCEL'] : [];
    if (b.mode !== 'URGENT') return base;
    const pending = b.priceChangeCents !== null;
    if (role === 'CLIENT') return pending ? [...base, 'ANSWER_PRICE'] : base;
    if (pending) return base.filter((a) => a !== 'AWAITING_CONFIRMATION');
    return b.status === 'IN_PROGRESS' && !b.finalPriceAt ? [...base, 'SET_FINAL_PRICE'] : base;
  }

  /** A completed scheduled booking with an address becomes a plan once per client, professional and category. */
  private async canMakeRecurring(
    b: NonNullable<Awaited<ReturnType<BookingsService['load']>>>,
  ): Promise<boolean> {
    if (b.status !== 'COMPLETED' || b.mode !== 'SCHEDULED' || !b.addressId) return false;
    if (b.workDays !== null) return false; // a multi-day job is not a routine visit
    if (b.recurringPlan || b.planFromThis) return false;
    const open = await this.prisma.db.recurringPlan.count({
      where: {
        clientId: b.clientId,
        professionalId: b.professionalId,
        category: { slug: b.category.slug },
        status: { in: ['ACTIVE', 'PAUSED'] },
      },
    });
    return open === 0;
  }

  async get(userId: string, id: string): Promise<BookingDto> {
    await this.releaseDue(id);
    await this.autoComplete(id);
    const b = await this.load(id);
    if (!b) throw notFound();
    const role = this.roleOf(b, userId);
    const money =
      role === 'CLIENT' ? await this.payments.forBooking(id) : { pending: null, receipts: [] };
    const serviceCents = b.priceCents;
    const showAddress = role === 'CLIENT' || ADDRESS_VISIBLE_TO_PRO.includes(b.status);
    return {
      id: b.id,
      status: b.status,
      mode: b.mode === 'URGENT' ? 'URGENT' : 'SCHEDULED',
      category: { slug: b.category.slug, name: b.category.name, icon: b.category.icon },
      title: b.recurringPlan?.title ?? b.request?.title ?? b.package?.title ?? b.category.name,
      scheduledStart: b.scheduledStart?.toISOString() ?? null,
      price: {
        serviceCents,
        clientFeeCents: b.clientFeeCents,
        totalCents: serviceCents + b.clientFeeCents,
        commissionCents: b.commissionCents,
        professionalNetCents: serviceCents - b.commissionCents,
        platformRevenueCents: b.commissionCents + b.clientFeeCents,
      },
      address: showAddress ? b.address : null,
      district: b.address?.district ?? null,
      urgent: (() => {
        if (b.mode !== 'URGENT') return null;
        const u = urgentAnswers(b.request?.answers);
        return {
          pickupLabel: showAddress ? (u?.pickupLabel ?? null) : null,
          destinationLabel: u?.destinationLabel ?? null,
          pickup: showAddress ? (u?.pickup ?? null) : null,
          destination: showAddress ? (u?.destination ?? null) : null,
          capCents: b.priceCapCents,
          finalPriceSet: b.finalPriceAt !== null,
          priceChange:
            b.priceChangeCents !== null
              ? { proposedCents: b.priceChangeCents, reason: b.priceChangeReason }
              : null,
        };
      })(),
      client: { firstName: b.client.name?.split(' ')[0] ?? 'Cliente' },
      professional: {
        id: b.professional.id,
        displayName: b.professional.displayName,
        avatarUrl: b.professional.user.avatarUrl,
        verified: b.professional.verifiedAt !== null,
      },
      recurring: b.recurringPlan
        ? {
            planId: b.recurringPlan.id,
            label: recurrenceLabel({
              frequency: b.recurringPlan.frequency,
              anchor: b.recurringPlan.anchorAt,
            }),
          }
        : null,
      canMakeRecurring: role === 'CLIENT' && (await this.canMakeRecurring(b)),
      multiDay:
        b.workDays !== null
          ? toMultiDayDto(
              {
                status: b.status,
                workDays: b.workDays,
                stages: b.stages,
                sessions: b.sessions,
                changeOrders: b.changeOrders,
                payments: b.payments,
              },
              role,
            )
          : null,
      pendingPayment: money.pending,
      payments: money.receipts,
      autoReleaseAt:
        b.workDays === null && b.status === 'AWAITING_CONFIRMATION' && b.deliveredAt
          ? new Date(b.deliveredAt.getTime() + BOOKING_AUTO_RELEASE_MS).toISOString()
          : null,
      viewerRole: role,
      allowedActions: this.actionsFor(b, role),
      cancellationFeeCents: b.cancellationFeeCents,
      cancelledBy: b.cancelledBy,
      events: b.events.map((e) => ({ toStatus: e.toStatus, at: e.at.toISOString() })),
      createdAt: b.createdAt.toISOString(),
    };
  }

  async list(userId: string, as: 'client' | 'pro'): Promise<BookingDto[]> {
    const db = this.prisma.db;
    let where: Prisma.BookingWhereInput;
    if (as === 'client') where = { clientId: userId };
    else {
      const pro = await approvedProfessional(this.prisma, userId);
      where = { professionalId: pro.id };
    }
    const rows = await db.booking.findMany({
      where,
      orderBy: [{ scheduledStart: 'asc' }],
      take: 100,
      select: { id: true },
    });
    return Promise.all(rows.map((r) => this.get(userId, r.id)));
  }

  /** Compare-and-set transition validated by the shared state machine, with an audit event. */
  async transition(
    tx: Tx,
    id: string,
    from: BookingStatus,
    to: BookingStatus,
    actor: BookingActor,
    actorId: string | null,
    data: Prisma.BookingUpdateManyMutationInput = {},
    rule: 'state-machine' | 'staged-cancel' = 'state-machine',
  ): Promise<void> {
    try {
      if (rule === 'staged-cancel') {
        if (to !== 'CANCELLED' || !canCancelStaged(from))
          throw new InvalidTransitionError(from, to, actor);
      } else assertTransition(from, to, actor);
    } catch (e) {
      if (e instanceof InvalidTransitionError) {
        throw new AppError(
          'BOOKING_INVALID_TRANSITION',
          'Esta ação não é possível no status atual.',
          HttpStatus.CONFLICT,
          { from, to },
        );
      }
      throw e;
    }
    const res = await tx.booking.updateMany({
      where: { id, status: from },
      data: { ...data, status: to },
    });
    if (res.count !== 1)
      throw new AppError(
        'BOOKING_STATE_CHANGED',
        'O agendamento mudou. Atualize a tela.',
        HttpStatus.CONFLICT,
      );
    await tx.bookingEvent.create({
      data: { bookingId: id, fromStatus: from, toStatus: to, actorId, actorType: actor },
    });
  }

  /**
   * Urgent call accepted (DEC-034): the client pre-authorized payment when calling, so the booking
   * starts CONFIRMED, with a sandbox capture (DEC-028) — same records as a regular payment.
   */
  async insertUrgentConfirmed(
    tx: Tx,
    b: Omit<InsertBooking, 'mode' | 'proposalId' | 'packageId' | 'locationFromRequest'>,
    method: 'PIX' | 'CARD',
    capCents: number,
  ): Promise<string> {
    const id = await this.insertBooking(tx, {
      ...b,
      mode: 'URGENT',
      proposalId: null,
      packageId: null,
      locationFromRequest: true,
    });
    const row = await tx.booking.findUniqueOrThrow({
      where: { id },
      select: { priceCents: true, clientFeeCents: true },
    });
    await this.payments.recordAuthorizedCapture(tx, {
      bookingId: id,
      method,
      amountCents: row.priceCents + row.clientFeeCents,
      purpose: 'BOOKING',
    });
    await this.transition(tx, id, 'PENDING_PAYMENT', 'CONFIRMED', 'SYSTEM', null, {
      acceptedAt: new Date(),
      priceCapCents: Math.max(capCents, row.priceCents),
    });
    return id;
  }

  /** Side effects once an urgent booking is committed: live hints + chat opened with contacts unlocked. */
  async afterUrgentAccepted(id: string): Promise<void> {
    const b = await this.prisma.db.booking.findUnique({
      where: { id },
      select: { clientId: true, professional: { select: { userId: true } } },
    });
    if (!b) return;
    this.realtime.emitToUser(b.clientId, 'booking.updated', { bookingId: id });
    this.realtime.emitToUser(b.professional.userId, 'booking.updated', { bookingId: id });
    const conv = await this.conversations.ensureForBooking(id);
    await this.conversations.system(
      conv,
      'Chamado aceito. O pagamento já estava autorizado: contatos e local liberados.',
    );
  }

  /**
   * Pays a one-visit booking (DEC-038). Card: charged now, confirmed at once. Pix: an open QR code
   * is returned in `pendingPayment`; the booking is confirmed when the provider's webhook arrives.
   */
  async pay(userId: string, id: string, input: PaymentMethodInput): Promise<BookingDto> {
    const b = await this.load(id);
    if (!b || this.roleOf(b, userId) !== 'CLIENT') throw notFound();
    if (b.workDays !== null) throw stagedOnly();
    if (b.status !== 'PENDING_PAYMENT') {
      if (b.status === 'CONFIRMED') return this.get(userId, id); // repeated tap: idempotent
      throw new AppError(
        'BOOKING_INVALID_TRANSITION',
        'Este agendamento não aguarda pagamento.',
        HttpStatus.CONFLICT,
      );
    }
    await this.payments.charge(
      {
        bookingId: id,
        stageIds: [],
        amountCents: b.priceCents + b.clientFeeCents,
        description: `Ajeita · ${b.category.name}`,
      },
      input,
      userId,
    );
    return this.get(userId, id);
  }

  async proAction(
    userId: string,
    id: string,
    to: (typeof PRO_STATUS_ACTIONS)[number],
  ): Promise<BookingDto> {
    const b = await this.load(id);
    if (!b || this.roleOf(b, userId) !== 'PROFESSIONAL') throw notFound();
    if (b.workDays !== null) throw stagedOnly();
    if (to === 'AWAITING_CONFIRMATION' && b.priceChangeCents !== null)
      throw new AppError(
        'PRICE_APPROVAL_PENDING',
        'Aguarde o cliente responder sobre o novo valor.',
        HttpStatus.CONFLICT,
      );
    // Live position is shared only while heading to the job (DEC-035): stop at arrival.
    const stopTracking: Prisma.BookingUpdateManyMutationInput =
      to === 'IN_PROGRESS'
        ? { proLocationAt: null, trackingStartM: null }
        : to === 'AWAITING_CONFIRMATION'
          ? { deliveredAt: new Date() }
          : {};
    await this.prisma.db.$transaction(async (tx) => {
      await this.transition(tx, id, b.status, to, 'PROFESSIONAL', userId, stopTracking);
      if (to === 'IN_PROGRESS')
        await tx.$executeRaw`UPDATE bookings SET pro_location = NULL WHERE id = ${id}::uuid`;
    });
    await this.announce(id, to, 'PROFESSIONAL');
    return this.get(userId, id);
  }

  async confirm(userId: string, id: string): Promise<BookingDto> {
    const b = await this.load(id);
    if (!b || this.roleOf(b, userId) !== 'CLIENT') throw notFound();
    if (b.workDays !== null) throw stagedOnly();
    await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + id}))`;
      await this.transition(tx, id, b.status, 'COMPLETED', 'CLIENT', userId, {
        completedAt: new Date(),
      });
      await tx.professionalProfile.update({
        where: { id: b.professional.id },
        data: { completedJobs: { increment: 1 } },
      });
      await this.payments.settleBooking(tx, id, 'COMPLETED');
    });
    await this.announce(id, 'COMPLETED', 'CLIENT');
    return this.get(userId, id);
  }

  /** One-visit booking delivered 48 h ago without an answer → completed and released (on read). */
  async autoComplete(id: string): Promise<void> {
    const cutoff = new Date(Date.now() - BOOKING_AUTO_RELEASE_MS);
    const due = await this.prisma.db.booking.findFirst({
      where: { id, workDays: null, status: 'AWAITING_CONFIRMATION', deliveredAt: { lte: cutoff } },
      select: { professionalId: true },
    });
    if (!due) return;
    let done = false;
    await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + id}))`;
      const fresh = await tx.booking.findUniqueOrThrow({ where: { id }, select: { status: true } });
      if (fresh.status !== 'AWAITING_CONFIRMATION') return;
      await this.transition(tx, id, 'AWAITING_CONFIRMATION', 'COMPLETED', 'SYSTEM', null, {
        completedAt: new Date(),
      });
      await tx.professionalProfile.update({
        where: { id: due.professionalId },
        data: { completedJobs: { increment: 1 } },
      });
      await this.payments.settleBooking(tx, id, 'COMPLETED');
      done = true;
    });
    if (done) await this.announce(id, 'COMPLETED', 'SYSTEM');
  }

  async cancel(userId: string, id: string): Promise<BookingDto> {
    const b = await this.load(id);
    if (!b) throw notFound();
    const role = this.roleOf(b, userId);
    if (b.workDays !== null) return this.cancelStaged(userId, role, b);
    const unpaid = b.status === 'PENDING_PAYMENT';
    const fee = unpaid
      ? 0
      : calculateCancellationFee({
          actor: role,
          mode: b.mode === 'URGENT' ? 'URGENT' : 'SCHEDULED',
          priceCents: b.priceCents,
          now: new Date(),
          scheduledStart: b.scheduledStart ?? undefined,
          acceptedAt: b.acceptedAt ?? undefined,
          enRoute: b.status === 'EN_ROUTE',
          urgentLateFeeCents: b.category.lateCancelFeeCents ?? undefined,
        }).feeCents;
    await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + id}))`;
      await this.transition(tx, id, b.status, 'CANCELLED', role, userId, {
        cancelledBy: role,
        cancellationFeeCents: fee,
      });
      // Fee to the professional, the rest back to the client; an open Pix is closed.
      await this.payments.settleBooking(tx, id, 'CANCELLED', fee);
    });
    await this.announce(id, 'CANCELLED', role);
    return this.get(userId, id);
  }

  // ───── Multi-day jobs (PRODUCT §13, DEC-037) ─────

  /** Creates the stages of an accepted multi-day proposal; booking totals become their sum. */
  async attachStages(
    tx: Tx,
    id: string,
    workDays: number,
    stages: StageInput[],
    opts: { proPlan: boolean },
  ): Promise<void> {
    const booking = await tx.booking.findUniqueOrThrow({
      where: { id },
      select: { category: { select: { commissionBps: true } } },
    });
    const policy = { ...DEFAULT_FEE_POLICY, commissionBps: booking.category.commissionBps };
    await tx.bookingStage.createMany({
      data: stages.map((s, i) => {
        const p = calculatePrice(s.priceCents, policy, opts);
        return {
          bookingId: id,
          seq: i + 1,
          title: s.title,
          days: s.days,
          priceCents: p.serviceCents,
          clientFeeCents: p.clientFeeCents,
          commissionCents: p.commissionCents,
        };
      }),
    });
    await tx.booking.update({ where: { id }, data: { workDays } });
    await this.recomputeTotals(tx, id);
  }

  /** Booking price = sum of its stages (changes with change orders). */
  async recomputeTotals(tx: Tx, id: string): Promise<void> {
    const sum = await tx.bookingStage.aggregate({
      where: { bookingId: id },
      _sum: { priceCents: true, clientFeeCents: true, commissionCents: true },
    });
    await tx.booking.update({
      where: { id },
      data: {
        priceCents: sum._sum.priceCents ?? 0,
        clientFeeCents: sum._sum.clientFeeCents ?? 0,
        commissionCents: sum._sum.commissionCents ?? 0,
      },
    });
  }

  /**
   * Moves the booking along with its stages: first stage paid → CONFIRMED; work started →
   * IN_PROGRESS; nothing left to pay or do → AWAITING_CONFIRMATION; every stage completed →
   * COMPLETED. A disputed stage keeps the booking open without blocking other stages.
   */
  async syncStaged(
    tx: Tx,
    id: string,
    actor: BookingActor,
    actorId: string | null,
  ): Promise<BookingStatus> {
    const b = await tx.booking.findUniqueOrThrow({
      where: { id },
      select: { status: true, professionalId: true, stages: { select: { status: true } } },
    });
    const live = b.stages.filter(isLiveStage);
    let status = b.status;
    const step = async (
      to: BookingStatus,
      by: BookingActor,
      data: Prisma.BookingUpdateManyMutationInput = {},
    ) => {
      await this.transition(tx, id, status, to, by, by === actor ? actorId : null, data);
      status = to;
    };
    if (
      status === 'PENDING_PAYMENT' &&
      b.stages.some((s) => s.status !== 'PENDING_PAYMENT' && s.status !== 'CANCELLED')
    )
      await step('CONFIRMED', 'SYSTEM', { acceptedAt: new Date() });
    if (
      status === 'CONFIRMED' &&
      live.some((s) => s.status !== 'PENDING_PAYMENT' && s.status !== 'PAID')
    )
      await step('IN_PROGRESS', 'PROFESSIONAL');
    if (
      status === 'IN_PROGRESS' &&
      live.length > 0 &&
      live.every(
        (s) =>
          s.status === 'AWAITING_CONFIRMATION' ||
          s.status === 'COMPLETED' ||
          s.status === 'DISPUTED',
      )
    )
      await step('AWAITING_CONFIRMATION', 'PROFESSIONAL');
    if (status === 'AWAITING_CONFIRMATION' && live.every((s) => s.status === 'COMPLETED')) {
      await step('COMPLETED', actor === 'CLIENT' ? 'CLIENT' : 'SYSTEM', {
        completedAt: new Date(),
      });
      await tx.professionalProfile.update({
        where: { id: b.professionalId },
        data: { completedJobs: { increment: 1 } },
      });
    }
    return status;
  }

  /** Delivered stages without a dispute for 48 h are released (evaluated on read, like other expirations). */
  async releaseDue(id: string): Promise<void> {
    const cutoff = new Date(Date.now() - STAGE_AUTO_RELEASE_MS);
    const due = await this.prisma.db.bookingStage.count({
      where: { bookingId: id, status: 'AWAITING_CONFIRMATION', deliveredAt: { lte: cutoff } },
    });
    if (due === 0) return;
    let to: BookingStatus | null = null;
    await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + id}))`;
      const ready = await tx.bookingStage.findMany({
        where: { bookingId: id, status: 'AWAITING_CONFIRMATION', deliveredAt: { lte: cutoff } },
        select: { id: true },
      });
      if (ready.length === 0) return;
      await tx.bookingStage.updateMany({
        where: { id: { in: ready.map((r) => r.id) } },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
      for (const r of ready) await this.payments.settleStage(tx, id, r.id, 'COMPLETED');
      to = await this.syncStaged(tx, id, 'SYSTEM', null);
    });
    if (to === 'COMPLETED') await this.announce(id, 'COMPLETED', 'SYSTEM');
  }

  /** Proportional cancellation of a multi-day job (PRODUCT §13). */
  private async cancelStaged(
    userId: string,
    role: 'CLIENT' | 'PROFESSIONAL',
    b: NonNullable<Awaited<ReturnType<BookingsService['load']>>>,
  ): Promise<BookingDto> {
    await this.prisma.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + b.id}))`;
      const fresh = await tx.booking.findUniqueOrThrow({
        where: { id: b.id },
        select: {
          status: true,
          scheduledStart: true,
          stages: {
            select: {
              id: true,
              status: true,
              priceCents: true,
              clientFeeCents: true,
              startedAt: true,
              refundedCents: true,
            },
          },
        },
      });
      const plan = cancelStages({
        stages: fresh.stages.map((s) => ({
          id: s.id,
          status: s.status,
          priceCents: s.priceCents,
          totalCents: s.priceCents + s.clientFeeCents - s.refundedCents,
          startedAt: s.startedAt,
        })),
        actor: role,
        now: new Date(),
        scheduledStart: fresh.scheduledStart ?? new Date(),
      });
      await this.transition(
        tx,
        b.id,
        fresh.status,
        'CANCELLED',
        role,
        userId,
        { cancelledBy: role, cancellationFeeCents: plan.feeCents },
        'staged-cancel',
      );
      for (const s of plan.stages) {
        const before = fresh.stages.find((x) => x.id === s.id);
        if (!before || before.status === s.to) continue;
        await tx.bookingStage.update({
          where: { id: s.id },
          data: {
            status: s.to,
            ...(s.to === 'COMPLETED' ? { completedAt: new Date() } : {}),
            ...(s.to === 'REFUNDED'
              ? { refundedCents: { increment: s.refundCents }, cancellationFeeCents: s.feeCents }
              : {}),
          },
        });
        if (s.to === 'COMPLETED') await this.payments.settleStage(tx, b.id, s.id, 'COMPLETED');
        else if (s.to === 'REFUNDED' || s.to === 'CANCELLED')
          await this.payments.settleStage(tx, b.id, s.id, 'CANCELLED', s.feeCents);
      }
    });
    await this.announce(b.id, 'CANCELLED', role);
    return this.get(userId, b.id);
  }
}
