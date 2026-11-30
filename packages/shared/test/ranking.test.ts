import { describe, expect, it } from 'vitest';
import {
  publicDistanceKm,
  rankingComponents,
  relevanceScore,
  type RankingInput,
  searchProfessionalsSchema,
} from '../src/index.js';

const base: RankingInput = {
  ratingSum: 480,
  ratingCount: 100,
  distanceM: 2000,
  serviceRadiusM: 10000,
  acceptanceRateBps: 9000,
  avgResponseSec: 600,
  completedJobs: 200,
  daysSinceActive: 1,
};

describe('relevanceScore', () => {
  it('normalizes every component to [0, 1]', () => {
    const extreme = rankingComponents({
      ...base,
      distanceM: 50_000,
      avgResponseSec: 99_999,
      completedJobs: 1e9,
      daysSinceActive: 999,
    });
    for (const v of Object.values(extreme)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it('prefers better rated, closer and more responsive professionals', () => {
    const s = relevanceScore(base);
    expect(relevanceScore({ ...base, ratingSum: 400 })).toBeLessThan(s);
    expect(relevanceScore({ ...base, distanceM: 9000 })).toBeLessThan(s);
    expect(relevanceScore({ ...base, avgResponseSec: 3000 })).toBeLessThan(s);
    expect(relevanceScore({ ...base, daysSinceActive: 45 })).toBeLessThan(s);
  });
  it('gives newcomers a discovery boost and penalizes cancellations', () => {
    const veteran = { ...base, completedJobs: 10 };
    const newcomer = { ...base, completedJobs: 9 };
    expect(relevanceScore(newcomer) - relevanceScore(veteran)).toBeGreaterThan(0.04);
    expect(relevanceScore({ ...base, recentCancellations: 2 })).toBeCloseTo(
      relevanceScore(base) - 0.1,
      4,
    );
  });
  it('a 5-star newcomer with no reviews does not outrank a proven professional', () => {
    const fresh = { ...base, ratingSum: 0, ratingCount: 0, completedJobs: 0, avgResponseSec: null };
    expect(relevanceScore(fresh)).toBeLessThan(relevanceScore(base));
  });
});

describe('publicDistanceKm', () => {
  it('rounds up to 0.5 km with a 0.5 km floor', () => {
    expect(publicDistanceKm(0)).toBe(0.5);
    expect(publicDistanceKm(120)).toBe(0.5);
    expect(publicDistanceKm(501)).toBe(1);
    expect(publicDistanceKm(2340)).toBe(2.5);
  });
});

describe('searchProfessionalsSchema', () => {
  it('coerces query strings and bounds coordinates to Brazil', () => {
    expect(searchProfessionalsSchema.parse({ lat: '-23.5', lng: '-46.6' })).toMatchObject({
      lat: -23.5,
      lng: -46.6,
      sort: 'relevance',
      limit: 20,
    });
    expect(searchProfessionalsSchema.safeParse({ lat: '48.8', lng: '2.3' }).success).toBe(false);
    expect(
      searchProfessionalsSchema.safeParse({ lat: '-23.5', lng: '-46.6', limit: '100' }).success,
    ).toBe(false);
  });
});
