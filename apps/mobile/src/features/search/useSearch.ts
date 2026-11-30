import {
  type LatLng,
  type ProfessionalCardDto,
  type PublicProfessionalDto,
  type SearchResultDto,
  type SearchSort,
} from '@ajeita/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useDefaultAddress } from '@/features/addresses/useAddresses';
import { useApi } from '@/features/auth/AuthProvider';
import { type ProCardData } from '@/ui/ProCard';

/** Where searches are centered: the client's default address (GPS or city centroid). */
export function useSearchOrigin(): {
  origin: LatLng | null;
  approximate: boolean;
  hasAddress: boolean;
} {
  const address = useDefaultAddress();
  return {
    origin: address?.location ?? null,
    approximate: address?.locationApproximate ?? false,
    hasAddress: !!address,
  };
}

const qs = (params: Record<string, string | number | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');

export function useProfessionalSearch(opts: {
  origin: LatLng | null;
  category?: string;
  sort: SearchSort;
  limit?: number;
}) {
  const api = useApi();
  const { origin, category, sort, limit = 20 } = opts;
  return useInfiniteQuery({
    queryKey: ['search', origin?.lat, origin?.lng, category ?? null, sort, limit],
    enabled: !!origin,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.get<SearchResultDto>(
        `/search/professionals?${qs({ lat: origin?.lat, lng: origin?.lng, category, sort, limit, cursor: pageParam })}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function usePublicProfessional(id: string, origin: LatLng | null) {
  const api = useApi();
  return useQuery({
    queryKey: ['professional', id, origin?.lat, origin?.lng],
    queryFn: () =>
      api.get<PublicProfessionalDto>(
        `/professionals/${id}?${qs({ lat: origin?.lat, lng: origin?.lng })}`,
      ),
  });
}

export function toCard(p: ProfessionalCardDto): ProCardData {
  return {
    id: p.id,
    name: p.displayName,
    craft: p.craft,
    avatarUrl: p.avatarUrl,
    verified: p.verified,
    distanceKm: p.distanceKm,
    ratingSum: p.ratingSum,
    ratingCount: p.ratingCount,
    completedJobs: p.completedJobs,
    startingPriceCents: p.startingPriceCents,
  };
}
