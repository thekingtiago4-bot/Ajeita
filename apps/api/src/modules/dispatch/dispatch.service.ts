import {
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import {
  calculatePrice,
  type createUrgentSchema,
  DEFAULT_FEE_POLICY,
  dispatchDeadline,
  type DispatchOfferDto,
  dispatchWave,
  DISPATCH_WAVE_MS,
  DISPATCH_WAVES_KM,
  etaMinutes,
  haversineM,
  MIN_TRIP_M,
  type presenceSchema,
  type PresenceDto,
  PRESENCE_FRESH_MS,
  publicDistanceKm,
  quoteUrgent,
  requiresDestination,
  type UrgentCallDto,
  type UrgentCallStatus,
  type urgentQuoteSchema,
  type UrgentQuoteDto,
} from '@ajeita/shared';
import { type z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { ENV, type Env } from '../../config/env.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { BookingsService, type UrgentAnswers, urgentAnswers } from '../orders/bookings.service.js';
import { approvedProfessional } from '../orders/pro-guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

type QuoteInput = z.output<typeof urgentQuoteSchema>;
type CreateInput = z.output<typeof createUrgentSchema>;
type PresenceInput = z.output<typeof presenceSchema>;

const notFound = () =>
  new AppError('URGENT_NOT_FOUND', 'Chamado não encontrado.', HttpStatus.NOT_FOUND);
const MAX_KM = DISPATCH_WAVES_KM[DISPATCH_WAVES_KM.length - 1] ?? 20;
/** Nearest online professionals per wave (keeps a wave from paging the whole city). */
const PER_WAVE = 15;

/**
 * Urgent dispatch (PRODUCT §4.4, DEC-034). A call is a service_request in URGENT mode; waves of
 * offers go to online professionals in a growing radius; the first accept wins through a single
 * compare-and-set on the request status. Waves advance on a timer and on every read, so a missed
 * tick never stalls a call. (A BullMQ job replaces the timer when the API runs on several nodes.)
 */
@Injectable()
export class DispatchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('DispatchService');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onModuleInit(): void {
    // Tests drive time explicitly through advance(id, now).
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.sweep(), 5_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  // ───── Client ─────

  private async urgentCategory(slug: string) {
    const c = await this.prisma.db.serviceCategory.findFirst({
      where: { slug, active: true, mode: { in: ['URGENT', 'BOTH'] } },
      select: {
        id: true,
        slug: true,
        name: true,
        icon: true,
        commissionBps: true,
        urgentBaseCents: true,
        urgentPerKmCents: true,
      },
    });
    if (!c || c.urgentBaseCents === null || c.urgentPerKmCents === null)
      throw new AppError(
        'CATEGORY_NOT_URGENT',
        'Este serviço não atende chamados urgentes.',
        HttpStatus.BAD_REQUEST,
      );
    return { ...c, urgentBaseCents: c.urgentBaseCents, urgentPerKmCents: c.urgentPerKmCents };
  }

  /** Online, fresh professionals of the category near a point (nearest first). */
  private async nearbyOnline(
    categoryId: string,
    p: { lat: number; lng: number },
    excludeUser: string,
  ) {
    const fresh = new Date(Date.now() - PRESENCE_FRESH_MS);
    return this.prisma.db.$queryRaw<Array<{ id: string; meters: number }>>`
      SELECT p.id, ST_Distance(p.last_location, ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography) AS meters
      FROM professional_profiles p
      JOIN professional_categories pc ON pc.professional_id = p.id AND pc.category_id = ${categoryId}::uuid
      JOIN users u ON u.id = p.user_id AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
      WHERE p.status = 'APPROVED' AND p.is_online AND p.last_location_at > ${fresh}
        AND p.user_id <> ${excludeUser}::uuid
        AND ST_DWithin(p.last_location, ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography, ${MAX_KM * 1000})
      ORDER BY meters
      LIMIT 50`;
  }

  async quote(clientId: string, input: QuoteInput): Promise<UrgentQuoteDto> {
    const c = await this.urgentCategory(input.categorySlug);
    if (requiresDestination(c.slug) && !input.destination)
      throw new AppError(
        'DESTINATION_REQUIRED',
        'Informe para onde levar o veículo.',
        HttpStatus.BAD_REQUEST,
      );
    const near = await this.nearbyOnline(c.id, input.pickup, clientId);
    const approachM = near[0]?.meters ?? null;
    const tripM =
      requiresDestination(c.slug) && input.destination
        ? haversineM(input.pickup, input.destination)
        : null;
    if (tripM !== null && tripM < MIN_TRIP_M)
      throw new AppError(
        'DESTINATION_TOO_CLOSE',
        'O destino é o mesmo lugar onde o veículo está. Escolha outro destino.',
        HttpStatus.BAD_REQUEST,
      );
    const q = quoteUrgent(
      { baseCents: c.urgentBaseCents, perKmCents: c.urgentPerKmCents },
      { tripM, approachM },
      new Date(),
    );
    return {
      estimateCents: q.estimateCents,
      minCents: q.minCents,
      maxCents: q.maxCents,
      pricedKm: q.pricedKm,
      onlineNearby: near.length,
      etaMin: approachM === null ? null : etaMinutes(approachM),
    };
  }

  async create(clientId: string, input: CreateInput): Promise<UrgentCallDto> {
    const db = this.prisma.db;
    const c = await this.urgentCategory(input.categorySlug);
    const q = await this.quote(clientId, input);
    const destination = requiresDestination(c.slug) ? (input.destination ?? null) : null;
    const answers: UrgentAnswers = {
      urgent: {
        pickup: input.pickup,
        pickupLabel: input.pickupLabel,
        destination,
        destinationLabel: destination ? (input.destinationLabel ?? null) : null,
        tripM: destination ? Math.round(haversineM(input.pickup, destination)) : null,
        note: input.note ?? null,
        method: input.method,
        quote: { estimateCents: q.estimateCents, minCents: q.minCents, maxCents: q.maxCents },
      },
    };
    const now = new Date();
    // One active call per client, serialized so a double tap cannot open two.
    const id = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'urgent:' + clientId}))`;
      const active = await tx.serviceRequest.findFirst({
        where: { clientId, mode: 'URGENT', status: 'OPEN', expiresAt: { gt: now } },
        select: { id: true },
      });
      if (active)
        throw new AppError(
          'URGENT_ALREADY_ACTIVE',
          'Você já tem um chamado em andamento.',
          HttpStatus.CONFLICT,
          {
            id: active.id,
          },
        );
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO service_requests (id, client_id, category_id, mode, title, description, answers, location,
          status, max_proposals, expires_at, updated_at)
        VALUES (gen_random_uuid(), ${clientId}::uuid, ${c.id}::uuid, 'URGENT', 'Chamado urgente', ${input.note ?? ''},
          ${JSON.stringify(answers)}::jsonb, ST_SetSRID(ST_MakePoint(${input.pickup.lng}, ${input.pickup.lat}), 4326)::geography,
          'OPEN', 1, ${dispatchDeadline(now)}, now())
        RETURNING id`;
      const created = rows[0]?.id;
      if (!created) throw new Error('urgent insert returned no id');
      return created;
    });
    await this.advance(id);
    return this.get(clientId, id);
  }

  async get(clientId: string, id: string): Promise<UrgentCallDto> {
    const owned = await this.prisma.db.serviceRequest.findFirst({
      where: { id, clientId, mode: 'URGENT' },
      select: { id: true },
    });
    if (!owned) throw notFound();
    await this.advance(id);
    const r = await this.prisma.db.serviceRequest.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        status: true,
        answers: true,
        createdAt: true,
        category: { select: { slug: true, name: true, icon: true } },
        bookings: { select: { id: true }, take: 1 },
        _count: { select: { offers: true } },
      },
    });
    const u = urgentAnswers(r.answers);
    const status: UrgentCallStatus =
      r.status === 'OPEN'
        ? 'SEARCHING'
        : r.status === 'BOOKED'
          ? 'ASSIGNED'
          : r.status === 'EXPIRED'
            ? 'NO_PROFESSIONAL'
            : 'CANCELLED';
    const wave = dispatchWave(Date.now() - r.createdAt.getTime()) ?? DISPATCH_WAVES_KM.length - 1;
    return {
      id: r.id,
      status,
      category: r.category,
      pickupLabel: u?.pickupLabel ?? '',
      destinationLabel: u?.destinationLabel ?? null,
      quote: u?.quote ?? { estimateCents: 0, minCents: 0, maxCents: 0 },
      wave,
      radiusKm: DISPATCH_WAVES_KM[wave] ?? MAX_KM,
      notifiedCount: r._count.offers,
      bookingId: r.bookings[0]?.id ?? null,
      searchEndsAt: dispatchDeadline(r.createdAt).toISOString(),
      createdAt: r.createdAt.toISOString(),
    };
  }

  /** Free while nobody accepted (PRODUCT §4.4.7). After that, the booking's own cancel applies. */
  async cancel(clientId: string, id: string): Promise<UrgentCallDto> {
    const res = await this.prisma.db.serviceRequest.updateMany({
      where: { id, clientId, mode: 'URGENT', status: 'OPEN' },
      data: { status: 'CANCELLED' },
    });
    if (res.count === 1) await this.pingOffered(id);
    return this.get(clientId, id);
  }

  // ───── Waves ─────

  /** Sends the offers due at `now` and closes calls whose last wave ran out. Idempotent. */
  async advance(id: string, now: Date = new Date()): Promise<void> {
    const r = await this.prisma.db.serviceRequest.findFirst({
      where: { id, mode: 'URGENT', status: 'OPEN' },
      select: {
        id: true,
        clientId: true,
        createdAt: true,
        category: { select: { name: true, commissionBps: true } },
        answers: true,
      },
    });
    if (!r) return;
    const wave = dispatchWave(now.getTime() - r.createdAt.getTime());
    if (wave === null) {
      const res = await this.prisma.db.serviceRequest.updateMany({
        where: { id, status: 'OPEN' },
        data: { status: 'EXPIRED' },
      });
      if (res.count === 1) {
        this.realtime.emitToUser(r.clientId, 'request.updated', { requestId: id });
        await this.pingOffered(id);
        await this.notifications.notify(
          r.clientId,
          { type: 'URGENT_NO_PROFESSIONAL', category: r.category.name },
          { screen: 'urgent', id },
        );
      }
      return;
    }
    const radiusM = (DISPATCH_WAVES_KM[wave] ?? MAX_KM) * 1000;
    const fresh = new Date(now.getTime() - PRESENCE_FRESH_MS);
    // ON CONFLICT: a professional is offered a call once, whatever the wave or concurrent sweeps.
    const offered = await this.prisma.db.$queryRaw<Array<{ user_id: string; meters: number }>>`
      WITH candidates AS (
        SELECT p.id, p.user_id, ST_Distance(p.last_location, r.location) AS meters
        FROM service_requests r
        JOIN professional_categories pc ON pc.category_id = r.category_id
        JOIN professional_profiles p ON p.id = pc.professional_id
        JOIN users u ON u.id = p.user_id AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
        WHERE r.id = ${id}::uuid AND p.status = 'APPROVED' AND p.is_online AND p.last_location_at > ${fresh}
          AND p.user_id <> r.client_id AND ST_DWithin(p.last_location, r.location, ${radiusM})
          AND NOT EXISTS (SELECT 1 FROM dispatch_offers o WHERE o.request_id = r.id AND o.professional_id = p.id)
        ORDER BY meters
        LIMIT ${PER_WAVE}
      ), ins AS (
        INSERT INTO dispatch_offers (id, request_id, professional_id, wave, offered_at)
        SELECT gen_random_uuid(), ${id}::uuid, c.id, ${wave}, ${now} FROM candidates c
        ON CONFLICT (request_id, professional_id) DO NOTHING
        RETURNING professional_id
      )
      SELECT c.user_id, c.meters FROM candidates c JOIN ins ON ins.professional_id = c.id`;
    if (offered.length === 0) return;
    const estimate = urgentAnswers(r.answers)?.quote.estimateCents ?? 0;
    const net = calculatePrice(estimate, {
      ...DEFAULT_FEE_POLICY,
      commissionBps: r.category.commissionBps,
    }).professionalNetCents;
    for (const o of offered) {
      this.realtime.emitToUser(o.user_id, 'dispatch.offer', { requestId: id });
      await this.notifications.notify(
        o.user_id,
        {
          type: 'URGENT_OFFER',
          category: r.category.name,
          distanceKm: publicDistanceKm(o.meters),
          netCents: net,
        },
        { screen: 'agenda' },
      );
    }
  }

  /** Advances every open urgent call (timer). Never throws: one bad call must not stop the others. */
  async sweep(now: Date = new Date()): Promise<void> {
    const open = await this.prisma.db.serviceRequest.findMany({
      where: { mode: 'URGENT', status: 'OPEN' },
      select: { id: true },
      take: 500,
    });
    for (const r of open) {
      try {
        await this.advance(r.id, now);
      } catch (e) {
        this.logger.warn(`advance failed: ${e instanceof Error ? e.name : 'unknown'}`);
      }
    }
  }

  /** Tells professionals who were offered a call that it changed (taken, cancelled, expired). */
  private async pingOffered(requestId: string): Promise<void> {
    const rows = await this.prisma.db.dispatchOffer.findMany({
      where: { requestId },
      select: { professional: { select: { userId: true } } },
    });
    for (const o of rows)
      this.realtime.emitToUser(o.professional.userId, 'dispatch.offer', { requestId });
  }

  // ───── Professional ─────

  async presence(userId: string): Promise<PresenceDto> {
    const p = await this.prisma.db.professionalProfile.findUnique({
      where: { userId },
      select: {
        status: true,
        isOnline: true,
        lastLocationAt: true,
        categories: {
          where: { category: { mode: { in: ['URGENT', 'BOTH'] } } },
          select: { category: { select: { slug: true } } },
        },
      },
    });
    const fresh = p?.lastLocationAt && p.lastLocationAt.getTime() > Date.now() - PRESENCE_FRESH_MS;
    return {
      online: !!p && p.status === 'APPROVED' && p.isOnline && !!fresh,
      lastLocationAt: p?.lastLocationAt?.toISOString() ?? null,
      urgentCategories: p?.status === 'APPROVED' ? p.categories.map((c) => c.category.slug) : [],
    };
  }

  async setPresence(userId: string, input: PresenceInput): Promise<PresenceDto> {
    const pro = await approvedProfessional(this.prisma, userId);
    if (input.online) {
      const current = await this.presence(userId);
      if (current.urgentCategories.length === 0)
        throw new AppError(
          'NO_URGENT_CATEGORY',
          'Cadastre um serviço de chamado urgente (ex.: borracheiro, chaveiro) para ficar online.',
          HttpStatus.BAD_REQUEST,
        );
    }
    if (input.location) {
      await this.prisma.db.$executeRaw`
        UPDATE professional_profiles SET is_online = ${input.online},
          last_location = ST_SetSRID(ST_MakePoint(${input.location.lng}, ${input.location.lat}), 4326)::geography,
          last_location_at = now(), updated_at = now()
        WHERE id = ${pro.id}::uuid`;
    } else {
      await this.prisma.db.professionalProfile.update({
        where: { id: pro.id },
        data: { isOnline: input.online },
      });
    }
    return this.presence(userId);
  }

  async offers(userId: string): Promise<DispatchOfferDto[]> {
    const pro = await approvedProfessional(this.prisma, userId);
    const rows = await this.prisma.db.$queryRaw<
      Array<{
        id: string;
        request_id: string;
        offered_at: Date;
        meters: number | null;
        answers: unknown;
        description: string;
        slug: string;
        name: string;
        icon: string;
        commission_bps: number;
      }>
    >`
      SELECT o.id, o.request_id, o.offered_at, ST_Distance(p.last_location, r.location) AS meters, r.answers,
        r.description, c.slug, c.name, c.icon, c.commission_bps
      FROM dispatch_offers o
      JOIN service_requests r ON r.id = o.request_id AND r.status = 'OPEN' AND r.mode = 'URGENT'
      JOIN service_categories c ON c.id = r.category_id
      JOIN professional_profiles p ON p.id = o.professional_id
      WHERE o.professional_id = ${pro.id}::uuid AND o.response IS NULL
      ORDER BY o.offered_at DESC`;
    return rows.map((o) => {
      const u = urgentAnswers(o.answers);
      const estimate = u?.quote.estimateCents ?? 0;
      return {
        id: o.id,
        requestId: o.request_id,
        category: { slug: o.slug, name: o.name, icon: o.icon },
        note: o.description || null,
        distanceKm: publicDistanceKm(o.meters ?? 0),
        tripKm: u?.tripM ? Math.round((u.tripM * 1.3) / 100) / 10 : null,
        estimateCents: estimate,
        professionalNetCents: calculatePrice(estimate, {
          ...DEFAULT_FEE_POLICY,
          commissionBps: o.commission_bps,
        }).professionalNetCents,
        expiresAt: new Date(o.offered_at.getTime() + DISPATCH_WAVE_MS).toISOString(),
        createdAt: o.offered_at.toISOString(),
      };
    });
  }

  private async ownOffer(userId: string, offerId: string) {
    const pro = await approvedProfessional(this.prisma, userId);
    const o = await this.prisma.db.dispatchOffer.findFirst({
      where: { id: offerId, professionalId: pro.id },
      select: {
        id: true,
        response: true,
        request: {
          select: { id: true, clientId: true, categoryId: true, answers: true, status: true },
        },
      },
    });
    if (!o) throw new AppError('OFFER_NOT_FOUND', 'Chamado não encontrado.', HttpStatus.NOT_FOUND);
    return { pro, o };
  }

  /** First accept wins: the OPEN → BOOKED compare-and-set admits exactly one professional. */
  async accept(userId: string, offerId: string): Promise<{ bookingId: string }> {
    const { pro, o } = await this.ownOffer(userId, offerId);
    const taken = () =>
      new AppError('DISPATCH_TAKEN', 'Outro profissional aceitou primeiro.', HttpStatus.CONFLICT);
    if (o.response === 'DECLINED')
      throw new AppError('OFFER_DECLINED', 'Você recusou este chamado.', HttpStatus.CONFLICT);
    const u = urgentAnswers(o.request.answers);
    if (!u) throw taken();
    const bookingId = await this.prisma.db.$transaction(async (tx) => {
      const won = await tx.serviceRequest.updateMany({
        where: { id: o.request.id, status: 'OPEN', expiresAt: { gt: new Date() } },
        data: { status: 'BOOKED' },
      });
      if (won.count !== 1) throw taken();
      await tx.dispatchOffer.update({
        where: { id: o.id },
        data: { response: 'ACCEPTED', respondedAt: new Date() },
      });
      return this.bookings.insertUrgentConfirmed(
        tx,
        {
          clientId: o.request.clientId,
          professionalId: pro.id,
          categoryId: o.request.categoryId,
          requestId: o.request.id,
          addressId: null,
          scheduledStart: new Date(),
          serviceCents: u.quote.estimateCents,
          proPlan: !!pro.proPlanUntil && pro.proPlanUntil > new Date(),
          destination: u.destination,
        },
        u.method,
        u.quote.maxCents,
      );
    });
    await this.bookings.afterUrgentAccepted(bookingId);
    await this.pingOffered(o.request.id);
    this.realtime.emitToUser(o.request.clientId, 'request.updated', { requestId: o.request.id });
    const meters = await this.prisma.db.$queryRaw<Array<{ m: number | null }>>`
      SELECT ST_Distance(p.last_location, r.location) AS m FROM professional_profiles p, service_requests r
      WHERE p.id = ${pro.id}::uuid AND r.id = ${o.request.id}::uuid`;
    const name = await this.prisma.db.professionalProfile.findUniqueOrThrow({
      where: { id: pro.id },
      select: { displayName: true },
    });
    await this.notifications.notify(
      o.request.clientId,
      { type: 'URGENT_ASSIGNED', proName: name.displayName, etaMin: etaMinutes(meters[0]?.m ?? 0) },
      { screen: 'booking', id: bookingId },
    );
    return { bookingId };
  }

  async decline(userId: string, offerId: string): Promise<void> {
    const { o } = await this.ownOffer(userId, offerId);
    if (o.response !== null) return;
    await this.prisma.db.dispatchOffer.updateMany({
      where: { id: o.id, response: null },
      data: { response: 'DECLINED', respondedAt: new Date() },
    });
  }
}
