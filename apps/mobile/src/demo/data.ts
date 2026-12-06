import { ALL_CATEGORIES, SERVICE_CATALOG } from '@ajeita/shared';

/**
 * Fictional demo data (never shipped to real users): professionals around Av. Paulista, São Paulo.
 * Deterministic so every presentation looks the same.
 */
export const DEMO_CENTER = { lat: -23.5614, lng: -46.6559 };

export interface DemoPro {
  id: string;
  name: string;
  bio: string;
  at: { lat: number; lng: number };
  radiusM: number;
  categories: Array<{ slug: string; years: number }>;
  ratingSum: number;
  ratingCount: number;
  completedJobs: number;
  avgResponseSec: number;
  acceptanceRateBps: number;
  memberSince: string;
  packages: Array<{
    id: string;
    categorySlug: string;
    title: string;
    description: string;
    priceCents: number;
    durationMin: number;
  }>;
}

const FIRST = [
  'Josué',
  'Marlene',
  'Caio',
  'Rita',
  'Everton',
  'Dalva',
  'Wellington',
  'Simone',
  'Ademir',
  'Kátia',
  'Rogério',
  'Neide',
  'Fabiano',
  'Luzia',
  'Gilmar',
  'Patrícia',
  'Valdir',
  'Cristiane',
  'Edson',
  'Rosângela',
];
const LAST = [
  'Andrade',
  'Souza',
  'Prates',
  'Valença',
  'Lima',
  'Nunes',
  'Barros',
  'Teixeira',
  'Moura',
  'Campos',
  'Freitas',
  'Rezende',
];
const BIOS = [
  'Atendo com hora marcada, levo meu material e deixo tudo limpo no final.',
  'Mais de 10 anos de experiência. Orçamento sem compromisso e garantia no serviço.',
  'Trabalho com capricho e pontualidade. Clientes fixos na região há anos.',
  'Faço o serviço completo e explico tudo antes de começar.',
];

export const REVIEW_SNIPPETS = [
  {
    author: 'Carla',
    rating: 5,
    comment: 'Chegou no horário, explicou tudo antes e deixou o lugar limpo.',
    tags: ['Pontual', 'Caprichoso'],
  },
  {
    author: 'Rafael',
    rating: 5,
    comment: 'Preço justo e resolveu de primeira. Já salvei para chamar de novo.',
    tags: ['Preço justo'],
  },
  {
    author: 'Sônia',
    rating: 4,
    comment: 'Bom serviço. Atrasou uns 15 minutos, mas avisou pelo chat.',
    tags: ['Educado'],
  },
  {
    author: 'Marcos',
    rating: 5,
    comment: 'Muito educado e cuidadoso com os móveis. Recomendo.',
    tags: ['Educado', 'Cuidadoso'],
  },
];

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function buildPros(): DemoPro[] {
  const rand = rng(7);
  const pros: DemoPro[] = [];
  // Guarantee at least two professionals per category near the center, then extra variety.
  const slugs = [...ALL_CATEGORIES.map((c) => c.slug), ...ALL_CATEGORIES.map((c) => c.slug)];
  slugs.forEach((slug, i) => {
    const cat = ALL_CATEGORIES.find((c) => c.slug === slug);
    if (!cat) return;
    const second = ALL_CATEGORIES[Math.floor(rand() * ALL_CATEGORIES.length)];
    const cats = [{ slug, years: 2 + Math.floor(rand() * 14) }];
    if (i % 3 === 0 && second && second.slug !== slug)
      cats.push({ slug: second.slug, years: 1 + Math.floor(rand() * 8) });
    const ratingCount = i % 9 === 0 ? 0 : Math.floor(12 + rand() * 230);
    const avg = 4.4 + rand() * 0.6;
    const id = `demo-pro-${i + 1}`;
    pros.push({
      id,
      name: `${FIRST[i % FIRST.length]} ${LAST[Math.floor(rand() * LAST.length)]}`,
      bio: BIOS[i % BIOS.length] ?? '',
      at: {
        lat: DEMO_CENTER.lat + (rand() - 0.5) * 0.12,
        lng: DEMO_CENTER.lng + (rand() - 0.5) * 0.12,
      },
      radiusM: [8, 10, 12, 15, 20][Math.floor(rand() * 5)]! * 1000,
      categories: cats,
      ratingCount,
      ratingSum: Math.min(5 * ratingCount, Math.round(avg * ratingCount)),
      completedJobs:
        ratingCount === 0 ? Math.floor(rand() * 4) : Math.round(ratingCount * (1.4 + rand())),
      avgResponseSec: Math.floor(180 + rand() * 2400),
      acceptanceRateBps: Math.floor(7500 + rand() * 2500),
      memberSince: new Date(
        Date.UTC(2025, Math.floor(rand() * 11), 1 + Math.floor(rand() * 27)),
      ).toISOString(),
      packages: cats.flatMap((c, k) => {
        const ref = ALL_CATEGORIES.find((x) => x.slug === c.slug);
        if (!ref) return [];
        const price = Math.round((ref.startingPriceCents * (0.95 + rand() * 0.5)) / 500) * 500;
        return [
          {
            id: `${id}-pkg-${k + 1}`,
            categorySlug: c.slug,
            title: `${ref.name} — serviço completo`,
            description: 'Inclui deslocamento na área de atendimento e material básico.',
            priceCents: price,
            durationMin: [60, 120, 180, 240][Math.floor(rand() * 4)]!,
          },
        ];
      }),
    });
  });
  return pros;
}

export const DEMO_PROS = buildPros();

export const DEMO_CATEGORIES = SERVICE_CATALOG.flatMap((g) =>
  g.categories.map((c) => ({
    slug: c.slug,
    name: c.name,
    description: c.description,
    icon: c.icon,
    mode: c.mode,
    group: { slug: g.slug, name: g.name },
  })),
);

/** Weekday business hours for every demo professional. */
export const DEMO_AVAILABILITY = [1, 2, 3, 4, 5]
  .flatMap((weekday) => [
    { weekday, startMinute: 480, endMinute: 720 },
    { weekday, startMinute: 780, endMinute: 1080 },
  ])
  .concat([{ weekday: 6, startMinute: 480, endMinute: 720 }]);

/** Haversine distance in meters. */
export function distanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
