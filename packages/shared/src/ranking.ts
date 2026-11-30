import { bayesianRating } from './rating.js';

/**
 * Relevance score (PRODUCT.md §5), pure so the API and tests share one definition.
 * Every component is normalized to [0, 1]; weights sum to 1 before penalties/boosts.
 */
export const RANKING_WEIGHTS = {
  quality: 0.35,
  proximity: 0.2,
  acceptance: 0.15,
  response: 0.1,
  volume: 0.1,
  recency: 0.1,
} as const;

/** "Novo no Ajeita" discovery boost for the first jobs. */
export const NEW_PRO_JOBS = 10;
export const NEW_PRO_BOOST = 0.05;

export interface RankingInput {
  ratingSum: number;
  ratingCount: number;
  distanceM: number;
  serviceRadiusM: number;
  acceptanceRateBps: number;
  avgResponseSec: number | null;
  completedJobs: number;
  daysSinceActive: number;
  /** Cancellations by the professional in the last 30 days. */
  recentCancellations?: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function rankingComponents(i: RankingInput) {
  return {
    quality: clamp01((bayesianRating(i.ratingSum, i.ratingCount) - 1) / 4),
    proximity: i.serviceRadiusM > 0 ? clamp01(1 - i.distanceM / i.serviceRadiusM) : 0,
    acceptance: clamp01(i.acceptanceRateBps / 10_000),
    // Unknown response time is neutral; 1 hour or slower scores 0.
    response: i.avgResponseSec === null ? 0.5 : clamp01(1 - i.avgResponseSec / 3600),
    volume: clamp01(Math.log10(1 + i.completedJobs) / Math.log10(1 + 500)),
    // Active today = 1, linearly down to 0 at 60 days.
    recency: clamp01(1 - i.daysSinceActive / 60),
  };
}

export function relevanceScore(i: RankingInput): number {
  const c = rankingComponents(i);
  let score =
    RANKING_WEIGHTS.quality * c.quality +
    RANKING_WEIGHTS.proximity * c.proximity +
    RANKING_WEIGHTS.acceptance * c.acceptance +
    RANKING_WEIGHTS.response * c.response +
    RANKING_WEIGHTS.volume * c.volume +
    RANKING_WEIGHTS.recency * c.recency;
  if (i.completedJobs < NEW_PRO_JOBS) score += NEW_PRO_BOOST;
  score -= 0.05 * Math.min(3, i.recentCancellations ?? 0);
  return Math.round(score * 10_000) / 10_000;
}

/**
 * Distances shown to clients are coarse so a professional's base point (often their home)
 * cannot be trilaterated from several searches. Rounded up to 0.5 km steps, minimum 0.5 km.
 */
export function publicDistanceKm(distanceM: number): number {
  return Math.max(0.5, Math.ceil(distanceM / 500) / 2);
}
