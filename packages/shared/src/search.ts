import { z } from 'zod';

export const SEARCH_SORTS = ['relevance', 'distance', 'rating', 'price'] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

export const searchProfessionalsSchema = z.object({
  category: z.string().min(2).max(60).optional(),
  lat: z.coerce.number().min(-34).max(6),
  lng: z.coerce.number().min(-74).max(-28),
  sort: z.enum(SEARCH_SORTS).default('relevance'),
  cursor: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});
export type SearchProfessionalsQuery = z.input<typeof searchProfessionalsSchema>;

export interface ProfessionalCardDto {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  verified: boolean;
  /** Name of the searched category, or the first one offered. */
  craft: string;
  distanceKm: number;
  ratingSum: number;
  ratingCount: number;
  completedJobs: number;
  /** Lowest active package price, or the category reference price. */
  startingPriceCents: number;
}

export interface SearchResultDto {
  items: ProfessionalCardDto[];
  nextCursor: string | null;
  /** Total approved professionals covering this point (for "N profissionais na sua região"). */
  total: number;
}

export interface PublicProfessionalDto {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  verified: boolean;
  memberSince: string;
  categories: Array<{ slug: string; name: string; yearsExperience: number }>;
  ratingSum: number;
  ratingCount: number;
  completedJobs: number;
  avgResponseMin: number | null;
  serviceRadiusKm: number;
  distanceKm: number | null;
  packages: Array<{
    id: string;
    categorySlug: string;
    title: string;
    description: string | null;
    priceCents: number;
    durationMin: number;
  }>;
  availability: Array<{ weekday: number; startMinute: number; endMinute: number }>;
  reviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    tags: string[];
    authorFirstName: string;
    publishedAt: string;
    reply: string | null;
  }>;
}
