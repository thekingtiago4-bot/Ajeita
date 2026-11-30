import { ALL_CATEGORIES, SERVICE_CATALOG, type ServiceCategoryDto } from '@ajeita/shared';
import { useQuery } from '@tanstack/react-query';
import { useApi } from '@/features/auth/AuthProvider';

/** Offline/first-paint fallback built from the shared catalog (DEC-015). */
const FALLBACK: ServiceCategoryDto[] = SERVICE_CATALOG.flatMap((g) =>
  g.categories.map((c) => ({
    slug: c.slug,
    name: c.name,
    description: c.description,
    icon: c.icon,
    mode: c.mode,
    group: { slug: g.slug, name: g.name },
  })),
);

export function useCategories() {
  const api = useApi();
  return useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => api.get<ServiceCategoryDto[]>('/catalog/categories'),
    placeholderData: FALLBACK,
    staleTime: 10 * 60_000,
  });
}

/** Static data that the API does not expose yet ("a partir de" prices). */
export function startingPriceOf(slug: string): number | undefined {
  return ALL_CATEGORIES.find((c) => c.slug === slug)?.startingPriceCents;
}
