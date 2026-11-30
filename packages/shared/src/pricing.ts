import { applyBps, assertCents, type Cents } from './money.js';

export interface FeePolicy {
  /** Commission charged to the professional, in bps (default 1500 = 15%). */
  commissionBps: number;
  /** Service fee charged to the client, in bps. */
  clientFeeBps: number;
  clientFeeMinCents: Cents;
  clientFeeMaxCents: Cents;
}

export const DEFAULT_FEE_POLICY: FeePolicy = {
  commissionBps: 1500,
  clientFeeBps: 500,
  clientFeeMinCents: 299,
  clientFeeMaxCents: 1990,
};

/** Pro subscription lowers commission by 3 percentage points. */
export const PRO_PLAN_COMMISSION_DISCOUNT_BPS = 300;

export interface PriceBreakdown {
  serviceCents: Cents;
  clientFeeCents: Cents;
  /** What the client pays. */
  totalCents: Cents;
  commissionCents: Cents;
  /** What the professional receives. */
  professionalNetCents: Cents;
  /** commission + client fee. */
  platformRevenueCents: Cents;
}

export function calculatePrice(
  serviceCents: Cents,
  policy: FeePolicy = DEFAULT_FEE_POLICY,
  opts: { proPlan?: boolean } = {},
): PriceBreakdown {
  assertCents(serviceCents, 'serviceCents');
  const commissionBps = Math.max(
    0,
    policy.commissionBps - (opts.proPlan ? PRO_PLAN_COMMISSION_DISCOUNT_BPS : 0),
  );
  const rawFee = applyBps(serviceCents, policy.clientFeeBps);
  const clientFeeCents =
    serviceCents === 0
      ? 0
      : Math.min(policy.clientFeeMaxCents, Math.max(policy.clientFeeMinCents, rawFee));
  const commissionCents = applyBps(serviceCents, commissionBps);
  return {
    serviceCents,
    clientFeeCents,
    totalCents: serviceCents + clientFeeCents,
    commissionCents,
    professionalNetCents: serviceCents - commissionCents,
    platformRevenueCents: commissionCents + clientFeeCents,
  };
}

export interface UrgentPricing {
  baseCents: Cents;
  perKmCents: Cents;
  /** Night surcharge (22h–6h) in bps. */
  nightSurchargeBps: number;
  /** Displayed range spread in bps (±). */
  spreadBps: number;
}

/** Estimate for on-demand categories (tow, tire...). `hour` is local hour 0–23. */
export function estimateUrgentPrice(
  pricing: UrgentPricing,
  distanceMeters: number,
  hour: number,
): { estimateCents: Cents; minCents: Cents; maxCents: Cents } {
  if (distanceMeters < 0 || !Number.isFinite(distanceMeters)) throw new RangeError('distance');
  const km = distanceMeters / 1000;
  let estimate = pricing.baseCents + Math.round(pricing.perKmCents * km);
  const isNight = hour >= 22 || hour < 6;
  if (isNight) estimate += applyBps(estimate, pricing.nightSurchargeBps);
  // Round to whole reais for display friendliness.
  const roundUp = (c: number) => Math.ceil(c / 100) * 100;
  const spread = applyBps(estimate, pricing.spreadBps);
  return {
    estimateCents: roundUp(estimate),
    minCents: roundUp(estimate - spread),
    maxCents: roundUp(estimate + spread),
  };
}
