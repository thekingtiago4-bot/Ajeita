import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type Posting } from '@ajeita/shared';
import { type Prisma } from '@ajeita/db';

type Tx = Prisma.TransactionClient;

export interface LedgerRefs {
  /** Null for payouts (not tied to one booking). */
  bookingId: string | null;
  stageId?: string | null;
  paymentId?: string | null;
  /** Professional profile id, stamped on PRO_RECEIVABLE lines (their balance). */
  professionalId?: string | null;
  payoutId?: string | null;
  memo: string;
}

/**
 * Double-entry ledger (DEC-006/038). One call = one transaction id; the database refuses, at
 * commit, any transaction that does not net to zero, and refuses edits/deletes (append-only).
 */
@Injectable()
export class LedgerService {
  async post(tx: Tx, postings: Posting[], refs: LedgerRefs): Promise<void> {
    if (postings.length === 0) return;
    const transactionId = randomUUID();
    await tx.ledgerEntry.createMany({
      data: postings.map((p) => ({
        transactionId,
        bookingId: refs.bookingId,
        stageId: refs.stageId ?? null,
        paymentId: refs.paymentId ?? null,
        payoutId: refs.payoutId ?? null,
        professionalId: p.account === 'PRO_RECEIVABLE' ? (refs.professionalId ?? null) : null,
        account: p.account,
        direction: p.direction,
        amountCents: p.amountCents,
        memo: refs.memo,
      })),
    });
  }

  /** Money still held for a booking (stageId null = the booking itself) or one of its stages. */
  async held(tx: Tx, bookingId: string, stageId: string | null): Promise<number> {
    const rows = await tx.ledgerEntry.groupBy({
      by: ['direction'],
      where: { bookingId, stageId, account: 'ESCROW' },
      _sum: { amountCents: true },
    });
    const sum = (d: 'DEBIT' | 'CREDIT') =>
      rows.find((r) => r.direction === d)?._sum.amountCents ?? 0;
    return sum('CREDIT') - sum('DEBIT');
  }
}
