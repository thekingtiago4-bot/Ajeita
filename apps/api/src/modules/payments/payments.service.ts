import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  captureEntries,
  type CardBrand,
  PAYMENT_FAILURES,
  type PaymentDto,
  type PaymentFailureCode,
  type PaymentMethodInput,
  type PaymentWebhook,
  PIX_EXPIRY_MS,
  refundEntries,
  releaseEntries,
  type Settlement,
  settleCancelled,
  settleCompleted,
} from '@ajeita/shared';
import { Prisma } from '@ajeita/db';
import { AppError } from '../../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CardsService } from './cards.service.js';
import { LedgerService } from './ledger.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment.provider.js';

type Tx = Prisma.TransactionClient;

/** What a charge pays for. Stage payments carry the stages; amounts per stage come from the stages. */
export interface ChargeTarget {
  bookingId: string;
  stageIds: string[];
  amountCents: number;
  description: string;
}

interface CapturedPayment {
  id: string;
  bookingId: string;
  stageIds: string[];
  amountCents: number;
}

/**
 * Orders register what a capture means for a booking/stage (confirm it, mark stages paid).
 * `inTx` returns false when the target is no longer payable (e.g. cancelled while the Pix was
 * open): the money is then refunded right away in the same transaction.
 */
export interface CaptureHandler {
  inTx(tx: Tx, p: CapturedPayment): Promise<boolean>;
  after(p: CapturedPayment): Promise<void>;
}

const CAPTURED_STATUSES = ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;
/** A card charge already running for the same booking blocks a second tap for this long. */
const IN_FLIGHT_MS = 60_000;

type PaymentRow = Prisma.PaymentGetPayload<object>;

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join();

/**
 * Money core (Sprint 8, DEC-038): charges through the provider, captures into escrow, refunds and
 * settles (release to the professional and the platform). Every movement is posted to the ledger
 * in the same database transaction as the state change it belongs to.
 */
@Injectable()
export class PaymentsService {
  private readonly log = new Logger(PaymentsService.name);
  private handler: CaptureHandler | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly cards: CardsService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  registerCaptureHandler(h: CaptureHandler): void {
    this.handler = h;
  }

  get sandbox(): boolean {
    return this.provider.sandbox;
  }

  private lock(tx: Tx, bookingId: string) {
    return tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'booking:' + bookingId}))`;
  }

  // ───── Charging ─────

  /**
   * Starts a payment. Pix: returns the open charge (the same one on a repeated tap) and waits for
   * the provider's webhook. Card: charged now; declined → 402 with a clear message.
   */
  async charge(
    target: ChargeTarget,
    input: PaymentMethodInput,
    payerId: string,
  ): Promise<PaymentRow> {
    // Saved card → the provider's reusable reference (only the payer's own cards).
    const cardToken =
      input.method === 'CARD' && input.savedCardId
        ? await this.cards.tokenFor(payerId, input.savedCardId)
        : input.cardToken;
    const existing = await this.prisma.db.$transaction(async (tx) => {
      await this.lock(tx, target.bookingId);
      await this.expireStale(tx, target.bookingId);
      const open = await tx.payment.findMany({
        where: { bookingId: target.bookingId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
      });
      if (input.method === 'PIX') {
        const same = open.find(
          (p) =>
            p.method === 'PIX' &&
            p.amountCents === target.amountCents &&
            sameSet(p.stageIds, target.stageIds) &&
            p.pixCopyPaste,
        );
        if (same) return { reuse: same, created: null };
      }
      if (
        open.some((p) => p.method === 'CARD' && Date.now() - p.createdAt.getTime() < IN_FLIGHT_MS)
      )
        throw new AppError(
          'PAYMENT_IN_PROGRESS',
          'Já existe um pagamento em andamento. Aguarde alguns segundos.',
          HttpStatus.CONFLICT,
        );
      // Switching method or amount: the old open Pix is closed (the provider cancels it).
      if (open.length > 0)
        await tx.payment.updateMany({
          where: { id: { in: open.map((p) => p.id) }, status: 'PENDING' },
          data: { status: 'EXPIRED', failureCode: 'REPLACED' },
        });
      const created = await tx.payment.create({
        data: {
          bookingId: target.bookingId,
          stageIds: target.stageIds,
          provider: this.provider.name,
          method: input.method,
          amountCents: target.amountCents,
          status: 'PENDING',
          idempotencyKey: `pay:${randomUUID()}`,
        },
      });
      return { reuse: null, created };
    });
    if (existing.reuse) return existing.reuse;
    const p = existing.created;

    if (input.method === 'PIX') {
      try {
        const pix = await this.provider.createPix({
          amountCents: p.amountCents,
          idempotencyKey: p.idempotencyKey,
          description: target.description,
          expiresAt: new Date(Date.now() + PIX_EXPIRY_MS),
        });
        return await this.prisma.db.payment.update({
          where: { id: p.id },
          data: {
            providerPaymentId: pix.providerPaymentId,
            pixCopyPaste: pix.copyPaste,
            pixExpiresAt: pix.expiresAt,
          },
        });
      } catch (e) {
        await this.prisma.db.payment.update({
          where: { id: p.id },
          data: { status: 'FAILED', failureCode: 'PROVIDER_ERROR' },
        });
        this.log.error(`pix charge failed for payment ${p.id}: ${String(e)}`);
        throw providerUnavailable();
      }
    }

    let result: Awaited<ReturnType<PaymentProvider['chargeCard']>>;
    try {
      result = await this.provider.chargeCard({
        amountCents: p.amountCents,
        idempotencyKey: p.idempotencyKey,
        cardToken: cardToken ?? '',
        description: target.description,
      });
    } catch (e) {
      await this.prisma.db.payment.update({
        where: { id: p.id },
        data: { status: 'FAILED', failureCode: 'PROVIDER_ERROR' },
      });
      this.log.error(`card charge failed for payment ${p.id}: ${String(e)}`);
      throw providerUnavailable();
    }
    if (result.status === 'FAILED') {
      await this.prisma.db.payment.update({
        where: { id: p.id },
        data: {
          status: 'FAILED',
          failureCode: result.failure,
          providerPaymentId: result.providerPaymentId,
          cardBrand: result.brand,
          cardLast4: result.last4,
        },
      });
      throw new AppError(
        result.failure,
        PAYMENT_FAILURES[result.failure],
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
    await this.capture(p.id, {
      providerPaymentId: result.providerPaymentId,
      brand: result.brand,
      last4: result.last4,
    });
    // "Salvar este cartão": only after the card was accepted; failing to save never fails the payment.
    if (input.saveCard && input.cardToken)
      await this.cards
        .save(payerId, { cardToken: input.cardToken, ...input.saveCard })
        .catch((e: unknown) =>
          this.log.warn(`could not save card for payment ${p.id}: ${String(e)}`),
        );
    return this.prisma.db.payment.findUniqueOrThrow({ where: { id: p.id } });
  }

  /**
   * Pending (or just expired) payment → captured, posted to escrow, handed to orders. Idempotent:
   * a second call for the same payment does nothing. Money that arrives for something no longer
   * payable is refunded at once.
   */
  private async capture(
    paymentId: string,
    extra: { providerPaymentId?: string; brand?: CardBrand; last4?: string; amountCents?: number },
  ): Promise<void> {
    const done = await this.prisma.db.$transaction(async (tx) => {
      const p0 = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!p0) return null;
      await this.lock(tx, p0.bookingId);
      const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
      if (p.status !== 'PENDING' && p.status !== 'EXPIRED') return null; // already handled
      if (extra.amountCents !== undefined && extra.amountCents !== p.amountCents) {
        this.log.error(`payment ${p.id}: provider amount ${extra.amountCents} ≠ ${p.amountCents}`);
        throw new AppError(
          'PAYMENT_AMOUNT_MISMATCH',
          'Valor divergente.',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      const late = p.status === 'EXPIRED';
      const now = new Date();
      const res = await tx.payment.updateMany({
        where: { id: p.id, status: p.status },
        data: {
          status: 'CAPTURED',
          capturedAt: now,
          failureCode: null,
          ...(extra.providerPaymentId ? { providerPaymentId: extra.providerPaymentId } : {}),
          ...(extra.brand ? { cardBrand: extra.brand, cardLast4: extra.last4 } : {}),
        },
      });
      if (res.count !== 1) return null;
      await this.postCapture(tx, p);
      const captured: CapturedPayment = {
        id: p.id,
        bookingId: p.bookingId,
        stageIds: p.stageIds,
        amountCents: p.amountCents,
      };
      const accepted = !late && this.handler ? await this.handler.inTx(tx, captured) : false;
      if (!accepted) {
        await this.refundFromPayment(tx, p.id, p.amountCents, 'paid after it was no longer due');
        return null;
      }
      return captured;
    });
    if (done && this.handler) await this.handler.after(done);
  }

  /** Capture posting: one line pair per funded stage (so each stage's escrow is traceable). */
  private async postCapture(tx: Tx, p: PaymentRow): Promise<void> {
    if (p.stageIds.length === 0) {
      await this.ledger.post(tx, captureEntries(p.amountCents), {
        bookingId: p.bookingId,
        paymentId: p.id,
        memo: p.purpose === 'ADJUSTMENT' ? 'capture (price adjustment)' : 'capture',
      });
      return;
    }
    const stages = await tx.bookingStage.findMany({
      where: { id: { in: p.stageIds } },
      select: { id: true, priceCents: true, clientFeeCents: true },
    });
    const sum = stages.reduce((a, s) => a + s.priceCents + s.clientFeeCents, 0);
    if (sum !== p.amountCents)
      throw new Error(`payment ${p.id}: stages total ${sum} ≠ ${p.amountCents}`);
    for (const s of stages)
      await this.ledger.post(tx, captureEntries(s.priceCents + s.clientFeeCents), {
        bookingId: p.bookingId,
        stageId: s.id,
        paymentId: p.id,
        memo: 'capture (stage)',
      });
  }

  /**
   * Money taken outside the charge flow — the urgent call, which the client authorized when calling
   * (DEC-034), and its price adjustment above the original amount. Recorded as captured on the
   * method chosen at the call. Real pre-authorization with a saved card: Sprint 8 part 2.
   */
  async recordAuthorizedCapture(
    tx: Tx,
    input: {
      bookingId: string;
      method: 'PIX' | 'CARD';
      amountCents: number;
      purpose: 'BOOKING' | 'ADJUSTMENT';
    },
  ): Promise<void> {
    const key = `booking:${input.bookingId}:${input.purpose === 'BOOKING' ? 'capture' : 'adjust'}`;
    const exists = await tx.payment.findUnique({ where: { idempotencyKey: key } });
    if (exists) return;
    const p = await tx.payment.create({
      data: {
        bookingId: input.bookingId,
        provider: this.provider.name,
        method: input.method,
        amountCents: input.amountCents,
        status: 'CAPTURED',
        capturedAt: new Date(),
        purpose: input.purpose,
        idempotencyKey: key,
      },
    });
    await this.postCapture(tx, p);
  }

  // ───── Webhooks ─────

  /** Verified, deduplicated, applied. Returns false for a duplicate delivery. */
  async handleWebhook(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>,
  ): Promise<boolean> {
    let event;
    try {
      event = this.provider.parseWebhook(rawBody, headers);
    } catch (e) {
      this.log.warn(`webhook refused: ${String(e)}`);
      throw new AppError('WEBHOOK_INVALID', 'Assinatura inválida.', HttpStatus.UNAUTHORIZED);
    }
    try {
      await this.prisma.db.webhookEvent.create({
        data: {
          provider: this.provider.name,
          eventId: event.id,
          payload: event,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return false;
      throw e;
    }
    try {
      await this.applyWebhook(event);
    } catch (e) {
      // Not processed: forget the delivery so the provider's retry is handled, not skipped.
      await this.prisma.db.webhookEvent.delete({
        where: { provider_eventId: { provider: this.provider.name, eventId: event.id } },
      });
      throw e;
    }
    await this.prisma.db.webhookEvent.update({
      where: { provider_eventId: { provider: this.provider.name, eventId: event.id } },
      data: { processedAt: new Date() },
    });
    return true;
  }

  private async applyWebhook(event: PaymentWebhook): Promise<void> {
    const p = await this.prisma.db.payment.findUnique({
      where: { providerPaymentId: event.data.providerPaymentId },
    });
    if (p) {
      if (event.type === 'payment.captured')
        await this.capture(p.id, { amountCents: event.data.amountCents });
      else
        await this.prisma.db.payment.updateMany({
          where: { id: p.id, status: 'PENDING' },
          data: {
            status: event.type === 'payment.expired' ? 'EXPIRED' : 'FAILED',
            failureCode:
              event.data.failure ??
              (event.type === 'payment.expired' ? 'PIX_EXPIRED' : 'CARD_DECLINED'),
          },
        });
    } else this.log.warn(`webhook for unknown payment ${event.data.providerPaymentId}`);
  }

  /** Open Pix charges past their deadline stop being payable (evaluated on read). */
  async expireStale(tx: Tx, bookingId: string): Promise<void> {
    await tx.payment.updateMany({
      where: { bookingId, status: 'PENDING', method: 'PIX', pixExpiresAt: { lte: new Date() } },
      data: { status: 'EXPIRED', failureCode: 'PIX_EXPIRED' },
    });
  }

  /** Booking cancelled or no longer waiting: any open charge is closed. */
  async closeOpen(tx: Tx, bookingId: string, stageIds?: string[]): Promise<void> {
    await tx.payment.updateMany({
      where: {
        bookingId,
        status: 'PENDING',
        ...(stageIds ? { stageIds: { hasSome: stageIds } } : {}),
      },
      data: { status: 'EXPIRED', failureCode: 'CLOSED' },
    });
  }

  // ───── Refunds and settlement ─────

  private async refundFromPayment(
    tx: Tx,
    paymentId: string,
    cents: number,
    memo: string,
    stageId?: string,
  ) {
    if (cents <= 0) return;
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const refunded = p.refundedCents + cents;
    if (refunded > p.amountCents) throw new Error(`refund above payment ${p.id}`);
    const res = await tx.payment.updateMany({
      where: { id: p.id, refundedCents: p.refundedCents },
      data: {
        refundedCents: refunded,
        status: refunded === p.amountCents ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
      },
    });
    if (res.count !== 1)
      throw new AppError('PAYMENT_STATE_CHANGED', 'Tente novamente.', HttpStatus.CONFLICT);
    await this.ledger.post(tx, refundEntries(cents), {
      bookingId: p.bookingId,
      stageId: stageId ?? null,
      paymentId: p.id,
      memo: `refund: ${memo}`,
    });
    if (p.providerPaymentId)
      await this.provider.refund({
        providerPaymentId: p.providerPaymentId,
        amountCents: cents,
        idempotencyKey: `refund:${p.id}:${refunded}`,
      });
  }

  /** Refunds part of a booking's own (non-stage) payments, newest first. */
  async refundBooking(tx: Tx, bookingId: string, cents: number, memo: string): Promise<void> {
    let left = cents;
    const pays = await tx.payment.findMany({
      where: {
        bookingId,
        stageIds: { isEmpty: true },
        status: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    for (const p of pays) {
      if (left <= 0) break;
      const take = Math.min(left, p.amountCents - p.refundedCents);
      await this.refundFromPayment(tx, p.id, take, memo);
      left -= take;
    }
    if (left > 0) throw new Error(`booking ${bookingId}: nothing left to refund ${left}`);
  }

  /** Refunds part of what a stage holds (cheaper stage after a change order, cancellation). */
  async refundStage(
    tx: Tx,
    bookingId: string,
    stageId: string,
    cents: number,
    memo: string,
  ): Promise<void> {
    if (cents <= 0) return;
    const p = await tx.payment.findFirst({
      where: { bookingId, stageIds: { has: stageId }, status: { in: [...CAPTURED_STATUSES] } },
      orderBy: { createdAt: 'desc' },
    });
    if (!p) throw new Error(`stage ${stageId}: no captured payment to refund`);
    await this.refundFromPayment(tx, p.id, cents, memo, stageId);
  }

  private async release(
    tx: Tx,
    bookingId: string,
    stageId: string | null,
    s: Settlement,
    professionalId: string,
  ) {
    await this.ledger.post(tx, releaseEntries(s.proCents, s.platformCents), {
      bookingId,
      stageId,
      professionalId,
      memo: s.platformCents > 0 ? 'release' : 'cancellation fee to professional',
    });
  }

  /**
   * Splits what a one-visit booking holds, exactly once (settled_at compare-and-set):
   * completed → professional + platform (+ any excess back to the client); cancelled → the fee to
   * the professional, the rest back to the client.
   */
  async settleBooking(
    tx: Tx,
    bookingId: string,
    outcome: 'COMPLETED' | 'CANCELLED',
    feeCents = 0,
  ): Promise<void> {
    await this.closeOpen(tx, bookingId);
    const res = await tx.booking.updateMany({
      where: { id: bookingId, settledAt: null },
      data: { settledAt: new Date() },
    });
    if (res.count !== 1) return;
    const held = await this.ledger.held(tx, bookingId, null);
    if (held === 0) return;
    const b = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: {
        priceCents: true,
        clientFeeCents: true,
        commissionCents: true,
        professionalId: true,
      },
    });
    const s =
      outcome === 'COMPLETED'
        ? settleCompleted({
            heldCents: held,
            serviceCents: b.priceCents,
            clientFeeCents: b.clientFeeCents,
            commissionCents: b.commissionCents,
          })
        : settleCancelled(held, feeCents);
    await this.refundBooking(
      tx,
      bookingId,
      s.refundCents,
      outcome === 'COMPLETED' ? 'price lower than paid' : 'cancellation',
    );
    await this.release(tx, bookingId, null, s, b.professionalId);
  }

  /** Same for one stage of a multi-day job (DEC-037): completed, or refunded on cancellation. */
  async settleStage(
    tx: Tx,
    bookingId: string,
    stageId: string,
    outcome: 'COMPLETED' | 'CANCELLED',
    feeCents = 0,
  ): Promise<void> {
    const res = await tx.bookingStage.updateMany({
      where: { id: stageId, bookingId, settledAt: null },
      data: { settledAt: new Date() },
    });
    if (res.count !== 1) return;
    if (outcome === 'CANCELLED') await this.closeOpen(tx, bookingId, [stageId]);
    const held = await this.ledger.held(tx, bookingId, stageId);
    if (held === 0) return;
    const st = await tx.bookingStage.findUniqueOrThrow({
      where: { id: stageId },
      select: {
        priceCents: true,
        clientFeeCents: true,
        commissionCents: true,
        booking: { select: { professionalId: true } },
      },
    });
    const s =
      outcome === 'COMPLETED'
        ? settleCompleted({
            heldCents: held,
            serviceCents: st.priceCents,
            clientFeeCents: st.clientFeeCents,
            commissionCents: st.commissionCents,
          })
        : settleCancelled(held, feeCents);
    await this.refundStage(
      tx,
      bookingId,
      stageId,
      s.refundCents,
      outcome === 'COMPLETED' ? 'stage price lower than paid' : 'stage cancelled',
    );
    await this.release(tx, bookingId, stageId, s, st.booking.professionalId);
  }

  // ───── Read side ─────

  toDto(p: PaymentRow): PaymentDto {
    const open = p.status === 'PENDING' && p.pixCopyPaste && p.pixExpiresAt;
    return {
      id: p.id,
      method: p.method,
      status: p.status === 'AUTHORIZED' ? 'PENDING' : p.status,
      amountCents: p.amountCents,
      refundedCents: p.refundedCents,
      pix: open ? { copyPaste: p.pixCopyPaste!, expiresAt: p.pixExpiresAt!.toISOString() } : null,
      card:
        p.cardBrand && p.cardLast4 ? { brand: p.cardBrand as CardBrand, last4: p.cardLast4 } : null,
      sandbox: this.provider.sandbox,
      createdAt: p.createdAt.toISOString(),
    };
  }

  /** Open Pix charge (not yet expired) and the receipts of a booking. */
  async forBooking(
    bookingId: string,
  ): Promise<{ pending: PaymentDto | null; receipts: PaymentDto[] }> {
    await this.prisma.db.$transaction((tx) => this.expireStale(tx, bookingId));
    const rows = await this.prisma.db.payment.findMany({
      where: { bookingId, status: { in: ['PENDING', ...CAPTURED_STATUSES] } },
      orderBy: { createdAt: 'asc' },
    });
    const pending = rows.filter((p) => p.status === 'PENDING' && p.method === 'PIX').at(-1);
    return {
      pending: pending ? this.toDto(pending) : null,
      receipts: rows.filter((p) => p.status !== 'PENDING').map((p) => this.toDto(p)),
    };
  }

  /** Sandbox only: the client "pays" the open Pix — goes through the signed webhook path. */
  async simulatePixPaid(userId: string, paymentId: string): Promise<void> {
    const p = await this.prisma.db.payment.findUnique({
      where: { id: paymentId },
      select: {
        providerPaymentId: true,
        amountCents: true,
        status: true,
        method: true,
        booking: { select: { clientId: true } },
      },
    });
    if (!p || p.booking.clientId !== userId || p.method !== 'PIX' || !p.providerPaymentId)
      throw new AppError('PAYMENT_NOT_FOUND', 'Pagamento não encontrado.', HttpStatus.NOT_FOUND);
    if (p.status !== 'PENDING')
      throw new AppError(
        'PAYMENT_NOT_PENDING',
        'Este Pix não está mais aberto.',
        HttpStatus.CONFLICT,
      );
    const fake = this.provider as unknown as {
      signedWebhook?: (
        type: 'payment.captured',
        data: { providerPaymentId: string; amountCents: number },
      ) => { body: Buffer; headers: Record<string, string> };
    };
    if (!this.provider.sandbox || !fake.signedWebhook)
      throw new AppError('NOT_FOUND', 'Não encontrado.', HttpStatus.NOT_FOUND);
    const hook = fake.signedWebhook('payment.captured', {
      providerPaymentId: p.providerPaymentId,
      amountCents: p.amountCents,
    });
    await this.handleWebhook(hook.body, hook.headers);
  }

  failureMessage(code: string | null): string | null {
    return code && code in PAYMENT_FAILURES ? PAYMENT_FAILURES[code as PaymentFailureCode] : null;
  }
}

function providerUnavailable(): AppError {
  return new AppError(
    'PAYMENT_PROVIDER_UNAVAILABLE',
    'Não conseguimos falar com o meio de pagamento. Tente de novo em instantes.',
    HttpStatus.SERVICE_UNAVAILABLE,
  );
}
