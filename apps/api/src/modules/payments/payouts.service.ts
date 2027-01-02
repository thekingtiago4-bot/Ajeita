import { randomUUID } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  type EarningsDto,
  type EarningsEntryDto,
  formatBRL,
  maskPixKey,
  normalizePixKey,
  type PayoutAccountDto,
  type PayoutAccountInput,
  type PayoutDto,
  payoutEntries,
  payoutReversalEntries,
  PAYOUT_MIN_CENTS,
  type PixKeyType,
  proBalance,
} from '@ajeita/shared';
import { type Prisma } from '@ajeita/db';
import { AppError } from '../../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LedgerService } from './ledger.service.js';
import { PAYMENT_PROVIDER, type PaymentProvider } from './payment.provider.js';

type Tx = Prisma.TransactionClient;
type AccountRow = {
  pixKeyType: string;
  pixKeyMasked: string;
  holderName: string;
  updatedAt: Date;
};
type PayoutRow = {
  id: string;
  amountCents: number;
  status: 'SCHEDULED' | 'PROCESSING' | 'PAID' | 'FAILED';
  pixKeyMasked: string;
  createdAt: Date;
  paidAt: Date | null;
};

/** States in which the client already paid and the money is still held for this professional. */
const HELD = ['CONFIRMED', 'EN_ROUTE', 'IN_PROGRESS', 'AWAITING_CONFIRMATION', 'DISPUTED'] as const;

/**
 * Professional earnings, receiving account and payouts (DEC-039). The balance is read from the
 * ledger (PRO_RECEIVABLE lines): released money becomes withdrawable D+2; a payout debits it first
 * and is credited back if the provider refuses it.
 */
@Injectable()
export class PayoutsService {
  private readonly log = new Logger('PayoutsService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
  ) {}

  private async profileId(userId: string): Promise<string> {
    const p = await this.prisma.db.professionalProfile.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!p)
      throw new AppError(
        'PRO_PROFILE_NOT_FOUND',
        'Crie seu perfil profissional primeiro.',
        HttpStatus.NOT_FOUND,
      );
    return p.id;
  }

  private accountDto(a: AccountRow): PayoutAccountDto {
    return {
      pixKeyType: a.pixKeyType as PixKeyType,
      pixKeyMasked: a.pixKeyMasked,
      holderName: a.holderName,
      updatedAt: a.updatedAt.toISOString(),
    };
  }

  private payoutDto(p: PayoutRow): PayoutDto {
    return {
      id: p.id,
      amountCents: p.amountCents,
      status: p.status === 'SCHEDULED' ? 'PROCESSING' : p.status,
      pixKeyMasked: p.pixKeyMasked,
      createdAt: p.createdAt.toISOString(),
      paidAt: p.paidAt?.toISOString() ?? null,
    };
  }

  private lines(db: Tx | PrismaService['db'], professionalId: string) {
    return db.ledgerEntry.findMany({
      where: { professionalId, account: 'PRO_RECEIVABLE' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        direction: true,
        amountCents: true,
        createdAt: true,
        payoutId: true,
        bookingId: true,
        memo: true,
        booking: { select: { category: { select: { name: true } } } },
      },
    });
  }

  /** What the client already paid and is held until they confirm: the professional's net share. */
  private async inEscrow(professionalId: string): Promise<number> {
    const db = this.prisma.db;
    const [single, stages] = await Promise.all([
      db.booking.aggregate({
        where: {
          professionalId,
          workDays: null,
          settledAt: null,
          status: { in: [...HELD] },
        },
        _sum: { priceCents: true, commissionCents: true },
      }),
      db.bookingStage.aggregate({
        where: {
          booking: { professionalId },
          settledAt: null,
          status: { in: ['PAID', 'IN_PROGRESS', 'AWAITING_CONFIRMATION', 'DISPUTED'] },
        },
        _sum: { priceCents: true, commissionCents: true },
      }),
    ]);
    return (
      (single._sum.priceCents ?? 0) -
      (single._sum.commissionCents ?? 0) +
      (stages._sum.priceCents ?? 0) -
      (stages._sum.commissionCents ?? 0)
    );
  }

  async earnings(userId: string, now = new Date()): Promise<EarningsDto> {
    const professionalId = await this.profileId(userId);
    const db = this.prisma.db;
    const [lines, account, payouts, inEscrowCents] = await Promise.all([
      this.lines(db, professionalId),
      db.payoutAccount.findUnique({ where: { professionalId } }),
      db.payout.findMany({
        where: { professionalId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.inEscrow(professionalId),
    ]);
    const b = proBalance(lines, now);
    const paidOutCents = payouts
      .filter((p) => p.status === 'PAID')
      .reduce((a, p) => a + p.amountCents, 0);
    const entries: EarningsEntryDto[] = lines.slice(0, 50).map((l) => {
      const category = l.booking?.category.name ?? 'Serviço';
      if (l.payoutId)
        return {
          id: l.id,
          kind: l.direction === 'DEBIT' ? 'PAYOUT' : 'PAYOUT_REVERSED',
          amountCents: l.direction === 'DEBIT' ? -l.amountCents : l.amountCents,
          title: l.direction === 'DEBIT' ? 'Saque via Pix' : 'Saque devolvido ao saldo',
          bookingId: null,
          at: l.createdAt.toISOString(),
          availableAt: null,
        };
      const fee = l.memo?.startsWith('cancellation') ?? false;
      return {
        id: l.id,
        kind: fee ? 'CANCELLATION_FEE' : 'RELEASE',
        amountCents: l.direction === 'CREDIT' ? l.amountCents : -l.amountCents,
        title: fee ? `Taxa de cancelamento · ${category}` : category,
        bookingId: l.bookingId,
        at: l.createdAt.toISOString(),
        availableAt: new Date(l.createdAt.getTime() + 2 * 86_400_000).toISOString(),
      };
    });
    return {
      availableCents: b.availableCents,
      pendingCents: b.pendingCents,
      inEscrowCents,
      paidOutCents,
      nextReleaseAt: b.nextReleaseAt?.toISOString() ?? null,
      minPayoutCents: PAYOUT_MIN_CENTS,
      payoutAccount: account ? this.accountDto(account) : null,
      entries,
      payouts: payouts.map((p) => this.payoutDto(p)),
      sandbox: this.provider.sandbox,
    };
  }

  /** Sets or replaces the Pix key. The full key goes to the provider only; we keep it masked. */
  async setAccount(userId: string, input: PayoutAccountInput): Promise<PayoutAccountDto> {
    const professionalId = await this.profileId(userId);
    const key = normalizePixKey(input.pixKeyType, input.pixKey);
    if (!key)
      throw new AppError(
        'VALIDATION_FAILED',
        'Chave Pix inválida para o tipo escolhido.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    let recipient: { providerRecipientId: string };
    try {
      recipient = await this.provider.createRecipient({
        professionalRef: professionalId,
        holderName: input.holderName,
        pixKeyType: input.pixKeyType,
        pixKey: key,
      });
    } catch (e) {
      this.log.error(`createRecipient failed for ${professionalId}: ${String(e)}`);
      throw new AppError(
        'PAYMENT_PROVIDER_UNAVAILABLE',
        'Não foi possível salvar a chave agora. Tente de novo em instantes.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    const data = {
      provider: this.provider.name,
      providerRecipientId: recipient.providerRecipientId,
      pixKeyType: input.pixKeyType,
      pixKeyMasked: maskPixKey(input.pixKeyType, key),
      holderName: input.holderName,
    };
    const row = await this.prisma.db.payoutAccount.upsert({
      where: { professionalId },
      create: { professionalId, ...data },
      update: data,
    });
    return this.accountDto(row);
  }

  /** Withdraws the available balance (or part of it) to the professional's Pix key. */
  async requestPayout(userId: string, amountCents?: number, now = new Date()): Promise<PayoutDto> {
    const professionalId = await this.profileId(userId);
    const created = await this.prisma.db.$transaction(async (tx) => {
      // One payout at a time per professional: balance read and debit are serialized.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'payout:' + professionalId}))`;
      const account = await tx.payoutAccount.findUnique({ where: { professionalId } });
      if (!account)
        throw new AppError(
          'PAYOUT_ACCOUNT_REQUIRED',
          'Cadastre sua chave Pix para receber.',
          HttpStatus.CONFLICT,
        );
      const b = proBalance(await this.lines(tx, professionalId), now);
      const amount = amountCents ?? b.availableCents;
      if (amount < PAYOUT_MIN_CENTS)
        throw new AppError(
          'PAYOUT_BELOW_MINIMUM',
          `O saque mínimo é ${formatBRL(PAYOUT_MIN_CENTS)}.`,
          HttpStatus.UNPROCESSABLE_ENTITY,
          { minCents: PAYOUT_MIN_CENTS, availableCents: b.availableCents },
        );
      if (amount > b.availableCents)
        throw new AppError(
          'PAYOUT_INSUFFICIENT_BALANCE',
          `Saldo disponível: ${formatBRL(b.availableCents)}.`,
          HttpStatus.UNPROCESSABLE_ENTITY,
          { availableCents: b.availableCents },
        );
      const payout = await tx.payout.create({
        data: {
          professionalId,
          amountCents: amount,
          status: 'PROCESSING',
          provider: this.provider.name,
          scheduledFor: now,
          pixKeyMasked: account.pixKeyMasked,
          idempotencyKey: `payout:${randomUUID()}`,
        },
      });
      await this.ledger.post(tx, payoutEntries(amount), {
        bookingId: null,
        professionalId,
        payoutId: payout.id,
        memo: 'payout',
      });
      return { payout, recipientId: account.providerRecipientId };
    });

    const { payout } = created;
    try {
      const res = await this.provider.payout({
        providerRecipientId: created.recipientId,
        amountCents: payout.amountCents,
        idempotencyKey: payout.idempotencyKey,
      });
      const row = await this.prisma.db.payout.update({
        where: { id: payout.id },
        data: {
          providerRef: res.providerPayoutId,
          status: res.status,
          paidAt: res.status === 'PAID' ? new Date() : null,
        },
      });
      return this.payoutDto(row);
    } catch (e) {
      // Adapter contract: throw only on a definitive refusal (uncertain outcome → PROCESSING).
      this.log.error(`payout ${payout.id} refused: ${String(e)}`);
      await this.fail(payout.id, professionalId, 'PROVIDER_REFUSED');
      throw new AppError(
        'PAYOUT_FAILED',
        'O saque não foi concluído e o valor voltou para o seu saldo. Confira a chave Pix e tente de novo.',
        HttpStatus.BAD_GATEWAY,
      );
    }
  }

  /** Refused payout → FAILED and the money credited back, exactly once. */
  async fail(payoutId: string, professionalId: string, code: string): Promise<void> {
    await this.prisma.db.$transaction(async (tx) => {
      const res = await tx.payout.updateMany({
        where: { id: payoutId, status: { in: ['SCHEDULED', 'PROCESSING'] } },
        data: { status: 'FAILED', failureCode: code },
      });
      if (res.count !== 1) return;
      const p = await tx.payout.findUniqueOrThrow({ where: { id: payoutId } });
      await this.ledger.post(tx, payoutReversalEntries(p.amountCents), {
        bookingId: null,
        professionalId,
        payoutId,
        memo: `payout reversed: ${code}`,
      });
    });
  }
}
