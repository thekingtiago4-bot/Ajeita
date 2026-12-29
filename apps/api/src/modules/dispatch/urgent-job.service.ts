import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type BookingDto,
  calculatePrice,
  classifyFinalPrice,
  DEFAULT_FEE_POLICY,
  etaMinutes,
  type finalPriceSchema,
  type LatLng,
  maxWithApproval,
  TRACKING_FRESH_MS,
  TRACKING_STATUSES,
  type TrackingDto,
  trackingProgress,
} from '@ajeita/shared';
import { geoPoint, type Prisma } from '@ajeita/db';
import { type z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { BookingsService } from '../orders/bookings.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';

type Tx = Prisma.TransactionClient;
type FinalPriceInput = z.output<typeof finalPriceSchema>;

const notFound = () =>
  new AppError('BOOKING_NOT_FOUND', 'Agendamento não encontrado.', HttpStatus.NOT_FOUND);
const sharingStatuses: readonly string[] = TRACKING_STATUSES;

/**
 * Urgent job after the accept (PRODUCT §4.4.5–6, DEC-035): the professional's live position while
 * heading out, and the final price (≤ cap directly; up to +10 % only with the client's approval).
 */
@Injectable()
export class UrgentJobService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bookings: BookingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly payments: PaymentsService,
  ) {}

  private async urgentBooking(id: string) {
    const b = await this.prisma.db.booking.findFirst({
      where: { id, mode: 'URGENT' },
      select: {
        id: true,
        status: true,
        clientId: true,
        priceCents: true,
        clientFeeCents: true,
        priceCapCents: true,
        finalPriceAt: true,
        priceChangeCents: true,
        proLocationAt: true,
        trackingStartM: true,
        category: { select: { commissionBps: true } },
        professional: {
          select: { id: true, userId: true, displayName: true, proPlanUntil: true },
        },
      },
    });
    if (!b) throw notFound();
    return b;
  }

  private ownAs(b: Awaited<ReturnType<UrgentJobService['urgentBooking']>>, userId: string) {
    if (b.clientId === userId) return 'CLIENT' as const;
    if (b.professional.userId === userId) return 'PROFESSIONAL' as const;
    throw notFound(); // IDOR: not a participant ⇒ indistinguishable from "does not exist"
  }

  // ───── Live position ─────

  async updateLocation(userId: string, id: string, p: LatLng): Promise<void> {
    const b = await this.urgentBooking(id);
    if (this.ownAs(b, userId) !== 'PROFESSIONAL') throw notFound();
    if (!sharingStatuses.includes(b.status))
      throw new AppError(
        'TRACKING_OFF',
        'A localização só é compartilhada a caminho do cliente.',
        HttpStatus.CONFLICT,
      );
    const point = geoPoint(p);
    await this.prisma.db.$transaction(async (tx) => {
      // tracking_start_m: distance when sharing began, for the progress bar.
      await tx.$executeRaw`
        UPDATE bookings SET pro_location = ${point}, pro_location_at = now(), updated_at = now(),
          tracking_start_m = COALESCE(tracking_start_m, ST_Distance(location, ${point})::int)
        WHERE id = ${id}::uuid AND status IN ('CONFIRMED', 'EN_ROUTE')`;
      // Keeps the professional's presence fresh for future dispatches.
      await tx.$executeRaw`
        UPDATE professional_profiles SET last_location = ${point}, last_location_at = now()
        WHERE id = ${b.professional.id}::uuid`;
    });
    this.realtime.emitToUser(b.clientId, 'booking.location', { bookingId: id });
  }

  async tracking(userId: string, id: string): Promise<TrackingDto> {
    const b = await this.urgentBooking(id);
    this.ownAs(b, userId);
    const rows = await this.prisma.db.$queryRaw<
      Array<{
        lat: number | null;
        lng: number | null;
        tlat: number;
        tlng: number;
        meters: number | null;
      }>
    >`
      SELECT ST_Y(pro_location::geometry) AS lat, ST_X(pro_location::geometry) AS lng,
        ST_Y(location::geometry) AS tlat, ST_X(location::geometry) AS tlng,
        ST_Distance(pro_location, location) AS meters
      FROM bookings WHERE id = ${id}::uuid`;
    const r = rows[0];
    const fresh = !!b.proLocationAt && b.proLocationAt.getTime() > Date.now() - TRACKING_FRESH_MS;
    const sharing = sharingStatuses.includes(b.status) && fresh && r?.lat != null;
    const target = r ? { lat: r.tlat, lng: r.tlng } : null;
    if (!sharing || !r || r.lat === null || r.lng === null || r.meters === null)
      return {
        sharing: false,
        position: null,
        updatedAt: null,
        distanceM: null,
        etaMin: null,
        progress: null,
        target,
      };
    const meters = Math.round(r.meters);
    return {
      sharing: true,
      position: { lat: r.lat, lng: r.lng },
      updatedAt: b.proLocationAt?.toISOString() ?? null,
      distanceM: meters,
      etaMin: meters < 100 ? 0 : etaMinutes(meters),
      progress: trackingProgress(b.trackingStartM, meters),
      target,
    };
  }

  // ───── Final price ─────

  /** Recomputes fee/commission, records the sandbox charge or refund, clears any pending change. */
  private async applyPrice(
    tx: Tx,
    b: Awaited<ReturnType<UrgentJobService['urgentBooking']>>,
    serviceCents: number,
  ): Promise<void> {
    const price = calculatePrice(
      serviceCents,
      { ...DEFAULT_FEE_POLICY, commissionBps: b.category.commissionBps },
      { proPlan: !!b.professional.proPlanUntil && b.professional.proPlanUntil > new Date() },
    );
    const res = await tx.booking.updateMany({
      where: { id: b.id, finalPriceAt: null },
      data: {
        priceCents: price.serviceCents,
        clientFeeCents: price.clientFeeCents,
        commissionCents: price.commissionCents,
        finalPriceAt: new Date(),
        priceChangeCents: null,
        priceChangeReason: null,
      },
    });
    if (res.count !== 1)
      throw new AppError(
        'FINAL_PRICE_ALREADY_SET',
        'O valor final já foi definido.',
        HttpStatus.CONFLICT,
      );
    const delta = price.totalCents - (b.priceCents + b.clientFeeCents);
    if (delta > 0) {
      // Above what was authorized at the call (approved by the client): extra capture (DEC-038).
      const original = await tx.payment.findFirst({
        where: {
          bookingId: b.id,
          purpose: 'BOOKING',
          status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] },
        },
        select: { method: true },
      });
      await this.payments.recordAuthorizedCapture(tx, {
        bookingId: b.id,
        method: original?.method ?? 'CARD',
        amountCents: delta,
        purpose: 'ADJUSTMENT',
      });
    } else if (delta < 0) {
      // Below the authorized amount: the difference goes back to the client right away.
      await this.payments.refundBooking(
        tx,
        b.id,
        -delta,
        'final price below the authorized amount',
      );
    }
  }

  async setFinalPrice(userId: string, id: string, input: FinalPriceInput): Promise<BookingDto> {
    const b = await this.urgentBooking(id);
    if (this.ownAs(b, userId) !== 'PROFESSIONAL') throw notFound();
    if (b.status !== 'IN_PROGRESS')
      throw new AppError(
        'FINAL_PRICE_NOT_NOW',
        'Defina o valor final durante o serviço.',
        HttpStatus.CONFLICT,
      );
    if (b.finalPriceAt || b.priceChangeCents !== null)
      throw new AppError(
        'FINAL_PRICE_ALREADY_SET',
        'O valor final já foi definido.',
        HttpStatus.CONFLICT,
      );
    const cap = b.priceCapCents ?? b.priceCents;
    const kind = classifyFinalPrice(cap, input.priceCents);
    if (kind === 'TOO_HIGH')
      throw new AppError(
        'FINAL_PRICE_TOO_HIGH',
        'O valor passa do máximo permitido para este chamado.',
        HttpStatus.BAD_REQUEST,
        { maxCents: maxWithApproval(cap) },
      );
    if (kind === 'OK') {
      await this.prisma.db.$transaction((tx) => this.applyPrice(tx, b, input.priceCents));
    } else {
      if (!input.reason || input.reason.length < 3)
        throw new AppError(
          'FINAL_PRICE_REASON_REQUIRED',
          'Explique ao cliente por que o valor passou do máximo.',
          HttpStatus.BAD_REQUEST,
        );
      const res = await this.prisma.db.booking.updateMany({
        where: { id, finalPriceAt: null, priceChangeCents: null, status: 'IN_PROGRESS' },
        data: { priceChangeCents: input.priceCents, priceChangeReason: input.reason },
      });
      if (res.count !== 1)
        throw new AppError(
          'FINAL_PRICE_ALREADY_SET',
          'O valor final já foi definido.',
          HttpStatus.CONFLICT,
        );
      await this.notifications.notify(
        b.clientId,
        {
          type: 'PRICE_APPROVAL_REQUESTED',
          proName: b.professional.displayName,
          priceCents: input.priceCents,
          capCents: cap,
        },
        { screen: 'booking', id },
      );
    }
    this.realtime.emitToUser(b.clientId, 'booking.updated', { bookingId: id });
    return this.bookings.get(userId, id);
  }

  /** Approve → the proposed price; reject → the cap (the maximum the client agreed to). */
  async answerPrice(userId: string, id: string, approve: boolean): Promise<BookingDto> {
    const b = await this.urgentBooking(id);
    if (this.ownAs(b, userId) !== 'CLIENT') throw notFound();
    const proposed = b.priceChangeCents;
    if (proposed === null)
      throw new AppError(
        'NO_PRICE_CHANGE',
        'Não há novo valor aguardando sua resposta.',
        HttpStatus.CONFLICT,
      );
    const finalCents = approve ? proposed : (b.priceCapCents ?? b.priceCents);
    await this.prisma.db.$transaction(async (tx) => {
      // Compare-and-set: two taps (or two devices) answer once.
      const res = await tx.booking.updateMany({
        where: { id, priceChangeCents: proposed },
        data: { priceChangeCents: null },
      });
      if (res.count !== 1)
        throw new AppError(
          'NO_PRICE_CHANGE',
          'Não há novo valor aguardando sua resposta.',
          HttpStatus.CONFLICT,
        );
      await this.applyPrice(tx, b, finalCents);
    });
    this.realtime.emitToUser(b.professional.userId, 'booking.updated', { bookingId: id });
    await this.notifications.notify(
      b.professional.userId,
      { type: 'PRICE_APPROVAL_ANSWERED', approved: approve, priceCents: finalCents },
      { screen: 'booking', id },
    );
    return this.bookings.get(userId, id);
  }
}
