/** Bayesian average (PRODUCT.md §4.7): prior mean m=4.5 with weight C=5. */
export const RATING_PRIOR_MEAN = 4.5;
export const RATING_PRIOR_WEIGHT = 5;

export function bayesianRating(
  sum: number,
  count: number,
  m = RATING_PRIOR_MEAN,
  c = RATING_PRIOR_WEIGHT,
): number {
  if (count < 0 || sum < 0) throw new RangeError('negative rating aggregate');
  if (count > 0 && (sum < count || sum > 5 * count))
    throw new RangeError('rating sum out of range');
  return (c * m + sum) / (c + count);
}

/** "4,8" — one decimal, pt-BR. */
export function formatRating(value: number): string {
  return (Math.round(value * 10) / 10).toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export const REVIEW_WINDOW_DAYS = 14;

/** Reviews are blind: revealed when both sides reviewed or the window closed. */
export function isReviewRevealed(params: {
  completedAt: Date;
  now: Date;
  clientReviewed: boolean;
  proReviewed: boolean;
}): boolean {
  if (params.clientReviewed && params.proReviewed) return true;
  const windowMs = REVIEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return params.now.getTime() - params.completedAt.getTime() >= windowMs;
}
