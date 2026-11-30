import { type ProCardData } from '@/ui/ProCard';

/**
 * Demonstration data for UI development only (Sprint 1). Replaced by API data in Sprint 3/5.
 * Names are fictional.
 */
export const DEMO_PROS: ProCardData[] = [
  {
    id: 'p1',
    name: 'Josué Andrade',
    craft: 'Marido de aluguel',
    verified: true,
    distanceKm: 1.8,
    ratingSum: 645,
    ratingCount: 132,
    completedJobs: 318,
    startingPriceCents: 9000,
  },
  {
    id: 'p2',
    name: 'Marlene Souza',
    craft: 'Diarista',
    verified: true,
    distanceKm: 2.4,
    ratingSum: 1008,
    ratingCount: 204,
    completedJobs: 512,
    startingPriceCents: 16000,
  },
  {
    id: 'p3',
    name: 'Caio Prates',
    craft: 'Piscineiro',
    verified: true,
    distanceKm: 4.1,
    ratingSum: 0,
    ratingCount: 0,
    completedJobs: 0,
    startingPriceCents: 12000,
  },
];
