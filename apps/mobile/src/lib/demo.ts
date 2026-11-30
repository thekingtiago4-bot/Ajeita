import { ALL_CATEGORIES } from '@ajeita/shared';
import { type ProCardData } from '@/ui/ProCard';

/**
 * Demonstration professionals for UI development (Sprints 1–4). Replaced by the
 * geo search API in Sprint 5. Names are fictional; screens using them show a "prévia" notice.
 */
export interface DemoPro extends ProCardData {
  categorySlug: string;
  bio: string;
  yearsExperience: number;
  responseMinutes: number;
  packages: Array<{ title: string; description: string; priceCents: number; durationMin: number }>;
  reviews: Array<{ author: string; rating: number; text: string; when: string; tags: string[] }>;
}

const people = [
  ['Josué Andrade', 'JA'],
  ['Marlene Souza', 'MS'],
  ['Caio Prates', 'CP'],
  ['Rita Valença', 'RV'],
  ['Everton Lima', 'EL'],
  ['Dalva Nunes', 'DN'],
] as const;

const reviewPool = [
  {
    author: 'Carla M.',
    rating: 5,
    text: 'Chegou no horário, explicou tudo antes e deixou o lugar limpo.',
    when: 'há 3 dias',
    tags: ['Pontual', 'Caprichoso'],
  },
  {
    author: 'Rafael T.',
    rating: 5,
    text: 'Preço justo e resolveu de primeira. Já salvei para chamar de novo.',
    when: 'há 1 semana',
    tags: ['Preço justo'],
  },
  {
    author: 'Sônia R.',
    rating: 4,
    text: 'Bom serviço. Atrasou uns 15 minutos, mas avisou pelo chat.',
    when: 'há 2 semanas',
    tags: ['Educado'],
  },
];

function seeded(i: number, n: number) {
  return (((i * 9301 + 49297) % 233280) / 233280) * n;
}

export const DEMO_PROS: DemoPro[] = ALL_CATEGORIES.flatMap((cat, ci) =>
  [0, 1, 2].map((k) => {
    const idx = (ci + k) % people.length;
    const [name] = people[idx] ?? people[0];
    const ratingCount = k === 2 ? 0 : Math.round(20 + seeded(ci * 3 + k, 220));
    const avg = 4.6 + seeded(ci + k, 0.4);
    return {
      id: `${cat.slug}-${k}`,
      categorySlug: cat.slug,
      name,
      craft: cat.name,
      verified: k !== 2 || ci % 2 === 0,
      distanceKm: Math.round((0.8 + seeded(ci * 7 + k, 6)) * 10) / 10,
      ratingCount,
      ratingSum: Math.round(avg * ratingCount),
      completedJobs:
        ratingCount === 0 ? 0 : Math.round(ratingCount * (1.6 + seeded(ci + k * 5, 1))),
      startingPriceCents: Math.round((cat.startingPriceCents * (0.9 + k * 0.12)) / 500) * 500,
      bio: `Trabalho com ${cat.name.toLowerCase()} há mais de ${4 + k * 3} anos. Atendo com hora marcada, levo meu material e deixo tudo organizado no final.`,
      yearsExperience: 4 + k * 3,
      responseMinutes: 5 + k * 12,
      packages: [
        {
          title: `${cat.name} — visita e orçamento`,
          description: 'Avaliação no local; o valor é abatido se você contratar.',
          priceCents: Math.max(5000, Math.round((cat.startingPriceCents * 0.5) / 500) * 500),
          durationMin: 60,
        },
        {
          title: `${cat.name} — serviço padrão`,
          description: cat.description,
          priceCents: cat.startingPriceCents + k * 2000,
          durationMin: 180,
        },
      ],
      reviews: ratingCount === 0 ? [] : reviewPool,
    };
  }),
);

export function demoProsFor(slug: string): DemoPro[] {
  return DEMO_PROS.filter((p) => p.categorySlug === slug).sort(
    (a, b) => a.distanceKm - b.distanceKm,
  );
}

export function demoPro(id: string): DemoPro | undefined {
  return DEMO_PROS.find((p) => p.id === id);
}

export const FEATURED_PROS: DemoPro[] = ['marido-de-aluguel-0', 'faxina-1', 'piscina-2']
  .map((id) => demoPro(id))
  .filter((p): p is DemoPro => p !== undefined);
