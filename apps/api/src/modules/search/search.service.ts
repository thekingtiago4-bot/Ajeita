import { HttpStatus, Injectable } from '@nestjs/common';
import {
  bayesianRating,
  type LatLng,
  type ProfessionalCardDto,
  type PublicProfessionalDto,
  publicDistanceKm,
  relevanceScore,
  type SearchResultDto,
  searchProfessionalsSchema,
} from '@ajeita/shared';
import { geoPoint, Prisma } from '@ajeita/db';
import { type z } from 'zod';
import { AppError } from '../../common/app-error.js';
import { PrismaService } from '../prisma/prisma.service.js';

type SearchQuery = z.output<typeof searchProfessionalsSchema>;

/** Hard cap on candidates ranked per request (documented in DEC-024). */
export const MAX_CANDIDATES = 500;
/** Upper bound of any service radius — lets PostGIS use the GiST index before the per-row radius check. */
const MAX_RADIUS_M = 100_000;

interface CandidateRow {
  id: string;
  user_id: string;
  rating_sum: number;
  rating_count: number;
  completed_jobs: number;
  acceptance_rate_bps: number;
  avg_response_sec: number | null;
  service_radius_m: number;
  distance_m: number;
  last_active: Date | null;
  min_price_cents: number | null;
}

interface CardRow {
  id: string;
  display_name: string;
  avatar_url: string | null;
  verified: boolean;
  craft: string | null;
  min_package_cents: number | null;
  reference_cents: number | null;
}

const encodeCursor = (offset: number) => Buffer.from(`o:${offset}`).toString('base64url');
function decodeCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  const m = /^o:(\d{1,5})$/.exec(Buffer.from(cursor, 'base64url').toString());
  if (!m?.[1]) throw new AppError('BAD_CURSOR', 'Página inválida.', HttpStatus.BAD_REQUEST);
  return Number(m[1]);
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Two phases (DEC-024): (1) a lean query returns every candidate with only the fields the ranking
   * needs; (2) display fields are loaded for the requested page only. Account status is checked in a
   * separate `id = ANY(...)` lookup: PostGIS cannot estimate per-row-radius selectivity (estimates 1 row),
   * so any JOIN/EXISTS on users degenerates into a nested loop with a sequential scan (measured 800 ms).
   */
  async search(q: SearchQuery): Promise<SearchResultDto> {
    const db = this.prisma.db;
    const point = geoPoint({ lat: q.lat, lng: q.lng });
    const categoryFilter = q.category
      ? Prisma.sql`AND EXISTS (SELECT 1 FROM professional_categories pc JOIN service_categories c ON c.id = pc.category_id
                               WHERE pc.professional_id = p.id AND c.slug = ${q.category} AND c.active)`
      : Prisma.empty;
    const categoryOfPackage = q.category
      ? Prisma.sql`AND sp.category_id = (SELECT id FROM service_categories WHERE slug = ${q.category})`
      : Prisma.empty;
    // Price is only needed for every candidate when sorting by price.
    const priceColumn =
      q.sort === 'price'
        ? Prisma.sql`COALESCE(
            (SELECT min(sp.price_cents) FROM service_packages sp WHERE sp.professional_id = p.id AND sp.active ${categoryOfPackage}),
            ${q.category ? Prisma.sql`(SELECT starting_price_cents FROM service_categories WHERE slug = ${q.category})` : Prisma.sql`(SELECT min(sc.starting_price_cents) FROM professional_categories x JOIN service_categories sc ON sc.id = x.category_id WHERE x.professional_id = p.id)`})`
        : Prisma.sql`NULL::int`;

    const rows = await db.$queryRaw<CandidateRow[]>`
      SELECT p.id, p.user_id, p.rating_sum, p.rating_count, p.completed_jobs, p.acceptance_rate_bps, p.avg_response_sec,
             p.service_radius_m, ST_Distance(p.base_location, ${point}) AS distance_m,
             p.last_active_at AS last_active,
             ${priceColumn} AS min_price_cents
      FROM professional_profiles p
      WHERE p.status = 'APPROVED'
        AND p.base_location IS NOT NULL
        AND ST_DWithin(p.base_location, ${point}, ${MAX_RADIUS_M})
        AND ST_DWithin(p.base_location, ${point}, p.service_radius_m)
        ${categoryFilter}
      ORDER BY distance_m
      LIMIT ${MAX_CANDIDATES}`;

    // Account status in one indexed lookup (see method doc: joining users here misplans).
    const active =
      rows.length === 0
        ? new Set<string>()
        : new Set(
            (
              await db.$queryRaw<Array<{ id: string }>>`
                SELECT id FROM users WHERE id = ANY(${rows.map((r) => r.user_id)}::uuid[])
                  AND status = 'ACTIVE' AND deleted_at IS NULL`
            ).map((u) => u.id),
          );

    const now = Date.now();
    const ranked = rows
      .filter((r) => active.has(r.user_id))
      .map((r) => ({
        row: r,
        score: relevanceScore({
          ratingSum: r.rating_sum,
          ratingCount: r.rating_count,
          distanceM: r.distance_m,
          serviceRadiusM: r.service_radius_m,
          acceptanceRateBps: r.acceptance_rate_bps,
          avgResponseSec: r.avg_response_sec,
          completedJobs: r.completed_jobs,
          daysSinceActive: r.last_active ? (now - r.last_active.getTime()) / 86_400_000 : 60,
        }),
        rating: bayesianRating(r.rating_sum, r.rating_count),
        price: r.min_price_cents ?? Number.MAX_SAFE_INTEGER,
      }));
    type Ranked = (typeof ranked)[number];
    const byId = (a: Ranked, b: Ranked) => a.row.id.localeCompare(b.row.id);
    const sorters: Record<SearchQuery['sort'], (a: Ranked, b: Ranked) => number> = {
      relevance: (a, b) => b.score - a.score || a.row.distance_m - b.row.distance_m || byId(a, b),
      distance: (a, b) => a.row.distance_m - b.row.distance_m || byId(a, b),
      rating: (a, b) =>
        b.rating - a.rating || b.row.rating_count - a.row.rating_count || byId(a, b),
      price: (a, b) => a.price - b.price || b.score - a.score || byId(a, b),
    };
    ranked.sort(sorters[q.sort]);

    const offset = decodeCursor(q.cursor);
    const page = ranked.slice(offset, offset + q.limit);
    const ids = page.map((r) => r.row.id);
    const cards =
      ids.length === 0
        ? []
        : await db.$queryRaw<CardRow[]>`
      SELECT p.id, p.display_name, u.avatar_url, (p.verified_at IS NOT NULL) AS verified,
             ${
               q.category
                 ? Prisma.sql`(SELECT name FROM service_categories WHERE slug = ${q.category})`
                 : Prisma.sql`(SELECT sc.name FROM professional_categories x JOIN service_categories sc ON sc.id = x.category_id
                               WHERE x.professional_id = p.id ORDER BY x.years_experience DESC, sc.name LIMIT 1)`
             } AS craft,
             (SELECT min(sp.price_cents) FROM service_packages sp WHERE sp.professional_id = p.id AND sp.active ${categoryOfPackage}) AS min_package_cents,
             ${
               q.category
                 ? Prisma.sql`(SELECT starting_price_cents FROM service_categories WHERE slug = ${q.category})`
                 : Prisma.sql`(SELECT min(sc.starting_price_cents) FROM professional_categories x JOIN service_categories sc ON sc.id = x.category_id WHERE x.professional_id = p.id)`
             } AS reference_cents
      FROM professional_profiles p JOIN users u ON u.id = p.user_id
      WHERE p.id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})`;
    const cardById = new Map(cards.map((c) => [c.id, c]));

    const items: ProfessionalCardDto[] = page.flatMap(({ row }) => {
      const c = cardById.get(row.id);
      if (!c) return [];
      return [
        {
          id: row.id,
          displayName: c.display_name,
          avatarUrl: c.avatar_url,
          verified: c.verified,
          craft: c.craft ?? '',
          distanceKm: publicDistanceKm(row.distance_m),
          ratingSum: row.rating_sum,
          ratingCount: row.rating_count,
          completedJobs: row.completed_jobs,
          startingPriceCents: c.min_package_cents ?? c.reference_cents ?? 0,
        },
      ];
    });
    const next = offset + q.limit;
    return {
      items,
      nextCursor: next < ranked.length ? encodeCursor(next) : null,
      total: ranked.length,
    };
  }

  async publicProfile(id: string, near?: LatLng): Promise<PublicProfessionalDto> {
    const db = this.prisma.db;
    const p = await db.professionalProfile.findFirst({
      where: { id, status: 'APPROVED', user: { status: 'ACTIVE', deletedAt: null } },
      select: {
        id: true,
        userId: true,
        displayName: true,
        bio: true,
        verifiedAt: true,
        createdAt: true,
        ratingSum: true,
        ratingCount: true,
        completedJobs: true,
        avgResponseSec: true,
        serviceRadiusM: true,
        user: { select: { avatarUrl: true } },
        categories: {
          select: { yearsExperience: true, category: { select: { slug: true, name: true } } },
        },
        packages: {
          where: { active: true },
          orderBy: { priceCents: 'asc' },
          select: {
            id: true,
            title: true,
            description: true,
            priceCents: true,
            durationMin: true,
            category: { select: { slug: true } },
          },
        },
        availability: {
          orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }],
          select: { weekday: true, startMinute: true, endMinute: true },
        },
      },
    });
    if (!p)
      throw new AppError(
        'PROFESSIONAL_NOT_FOUND',
        'Profissional não encontrado.',
        HttpStatus.NOT_FOUND,
      );

    let distanceKm: number | null = null;
    if (near) {
      const [d] = await db.$queryRaw<Array<{ m: number | null }>>`
        SELECT ST_Distance(base_location, ${geoPoint(near)}) AS m FROM professional_profiles WHERE id = ${id}::uuid`;
      distanceKm = d?.m != null ? publicDistanceKm(d.m) : null;
    }

    const reviews = await db.review.findMany({
      where: {
        targetId: p.userId,
        direction: 'CLIENT_TO_PRO',
        publishedAt: { not: null },
        hiddenAt: null,
      },
      orderBy: { publishedAt: 'desc' },
      take: 20,
      select: {
        id: true,
        rating: true,
        comment: true,
        tags: true,
        publishedAt: true,
        reply: true,
        author: { select: { name: true } },
      },
    });

    return {
      id: p.id,
      displayName: p.displayName,
      avatarUrl: p.user.avatarUrl,
      bio: p.bio,
      verified: p.verifiedAt !== null,
      memberSince: p.createdAt.toISOString(),
      categories: p.categories.map((c) => ({
        slug: c.category.slug,
        name: c.category.name,
        yearsExperience: c.yearsExperience,
      })),
      ratingSum: p.ratingSum,
      ratingCount: p.ratingCount,
      completedJobs: p.completedJobs,
      avgResponseMin:
        p.avgResponseSec === null ? null : Math.max(1, Math.round(p.avgResponseSec / 60)),
      serviceRadiusKm: Math.round(p.serviceRadiusM / 1000),
      distanceKm,
      packages: p.packages.map((k) => ({
        id: k.id,
        categorySlug: k.category.slug,
        title: k.title,
        description: k.description,
        priceCents: k.priceCents,
        durationMin: k.durationMin,
      })),
      availability: p.availability,
      reviews: reviews.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        tags: r.tags,
        authorFirstName: r.author.name?.split(' ')[0] ?? 'Cliente',
        publishedAt: (r.publishedAt ?? new Date(0)).toISOString(),
        reply: r.reply,
      })),
    };
  }
}
