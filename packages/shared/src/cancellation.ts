import { applyBps, type Cents } from './money.js';

export type CancelActor = 'CLIENT' | 'PROFESSIONAL';

export interface CancellationInput {
  actor: CancelActor;
  mode: 'SCHEDULED' | 'URGENT';
  priceCents: Cents;
  now: Date;
  /** Scheduled start (SCHEDULED mode). */
  scheduledStart?: Date;
  /** When the professional accepted (URGENT mode). */
  acceptedAt?: Date;
  /** Professional already marked "on the way". */
  enRoute: boolean;
  /** Category fixed fee for late urgent cancellation. */
  urgentLateFeeCents?: Cents;
}

export interface CancellationResult {
  /** Charged to the client and paid to the professional. */
  feeCents: Cents;
  refundCents: Cents;
  reason:
    | 'PRO_CANCELLED'
    | 'FREE_WINDOW'
    | 'LATE_SCHEDULED'
    | 'EN_ROUTE'
    | 'URGENT_GRACE'
    | 'URGENT_LATE';
}

export const FREE_CANCEL_BEFORE_MS = 2 * 60 * 60 * 1000;
export const URGENT_GRACE_MS = 2 * 60 * 1000;

/** Implements PRODUCT.md §4.8. */
export function calculateCancellationFee(input: CancellationInput): CancellationResult {
  const { priceCents } = input;
  const result = (feeCents: number, reason: CancellationResult['reason']): CancellationResult => {
    const fee = Math.min(priceCents, feeCents);
    return { feeCents: fee, refundCents: priceCents - fee, reason };
  };

  if (input.actor === 'PROFESSIONAL') return result(0, 'PRO_CANCELLED');

  if (input.enRoute) return result(Math.max(2000, applyBps(priceCents, 3000)), 'EN_ROUTE');

  if (input.mode === 'URGENT') {
    if (!input.acceptedAt) return result(0, 'URGENT_GRACE');
    const elapsed = input.now.getTime() - input.acceptedAt.getTime();
    return elapsed <= URGENT_GRACE_MS
      ? result(0, 'URGENT_GRACE')
      : result(input.urgentLateFeeCents ?? 2000, 'URGENT_LATE');
  }

  if (!input.scheduledStart) throw new Error('scheduledStart is required for SCHEDULED bookings');
  const untilStart = input.scheduledStart.getTime() - input.now.getTime();
  if (untilStart >= FREE_CANCEL_BEFORE_MS) return result(0, 'FREE_WINDOW');
  return result(Math.max(1500, applyBps(priceCents, 2000)), 'LATE_SCHEDULED');
}
