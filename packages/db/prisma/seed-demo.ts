/**
 * Development-only demo data: fictional APPROVED professionals around the pilot area (São Paulo, Av. Paulista),
 * so the client app shows real search results. Idempotent (phones in a reserved fake range are replaced).
 * Refuses to run in production.
 */
import { ALL_CATEGORIES } from '@ajeita/shared';
import { createPrismaClient } from '../src/client.js';
import { geoPoint } from '../src/geo.js';

if (process.env.NODE_ENV === 'production')
  throw new Error('seed-demo must never run in production');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const prisma = createPrismaClient({ connectionString: url, max: 2 });

const CENTER = { lat: -23.5614, lng: -46.6559 };
const COUNT = 60;

const first = [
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
const last = [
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
const bios = [
  'Atendo com hora marcada, levo meu material e deixo tudo limpo no final.',
  'Mais de 10 anos de experiência. Orçamento sem compromisso e garantia no serviço.',
  'Trabalho com capricho e pontualidade. Clientes fixos na região há anos.',
  'Faço o serviço completo e explico tudo antes de começar.',
];

/** Deterministic pseudo-random so reruns produce the same data. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

async function main() {
  const rand = rng(42);
  const cats = await prisma.serviceCategory.findMany({
    select: { id: true, slug: true, startingPriceCents: true, name: true },
  });
  if (cats.length === 0) throw new Error('Run the catalog seed first (pnpm db:seed)');
  const bySlug = new Map(cats.map((c) => [c.slug, c]));

  // Reserved fake range +5511900000001..+5511900000060 (never assigned to real users in dev).
  const phones = Array.from({ length: COUNT }, (_, i) => `+55119${String(i + 1).padStart(8, '0')}`);
  await prisma.user.deleteMany({ where: { phone: { in: phones } } });

  for (let i = 0; i < COUNT; i++) {
    const name = `${first[i % first.length]} ${last[Math.floor(rand() * last.length)]}`;
    const nCats = 1 + Math.floor(rand() * 2);
    const picked = new Set<string>();
    while (picked.size < nCats)
      picked.add(ALL_CATEGORIES[Math.floor(rand() * ALL_CATEGORIES.length)]?.slug ?? 'faxina');
    const ratingCount = i % 7 === 0 ? 0 : Math.floor(5 + rand() * 220);
    const avg = 4.3 + rand() * 0.7;
    // Within ~12 km of the center.
    const at = { lat: CENTER.lat + (rand() - 0.5) * 0.2, lng: CENTER.lng + (rand() - 0.5) * 0.2 };

    const user = await prisma.user.create({
      data: {
        phone: phones[i] ?? '',
        name,
        roles: ['CLIENT', 'PROFESSIONAL'],
        phoneVerifiedAt: new Date(),
      },
    });
    const profile = await prisma.professionalProfile.create({
      data: {
        userId: user.id,
        displayName: name,
        bio: bios[i % bios.length] ?? null,
        status: 'APPROVED',
        verifiedAt: new Date(Date.now() - rand() * 400 * 86_400_000),
        lastActiveAt: new Date(Date.now() - rand() * 20 * 86_400_000),
        serviceRadiusM: [5, 10, 10, 15, 20][Math.floor(rand() * 5)]! * 1000,
        ratingCount,
        ratingSum: Math.min(5 * ratingCount, Math.round(avg * ratingCount)),
        completedJobs:
          ratingCount === 0 ? Math.floor(rand() * 3) : Math.round(ratingCount * (1.4 + rand())),
        acceptanceRateBps: Math.floor(7000 + rand() * 3000),
        avgResponseSec: Math.floor(120 + rand() * 3000),
        documentLast4: '0000',
        categories: {
          create: [...picked].map((slug) => ({
            categoryId: bySlug.get(slug)!.id,
            yearsExperience: Math.floor(1 + rand() * 15),
          })),
        },
        availability: {
          create: [1, 2, 3, 4, 5].flatMap((weekday) => [
            { weekday, startMinute: 480, endMinute: 720 },
            { weekday, startMinute: 780, endMinute: 1080 },
          ]),
        },
      },
    });
    await prisma.$executeRaw`UPDATE professional_profiles SET base_location = ${geoPoint(at)} WHERE id = ${profile.id}::uuid`;
    for (const slug of picked) {
      const c = bySlug.get(slug)!;
      const price = Math.round((c.startingPriceCents * (0.9 + rand() * 0.6)) / 500) * 500;
      await prisma.servicePackage.create({
        data: {
          professionalId: profile.id,
          categoryId: c.id,
          title: `${c.name} — serviço padrão`,
          description: 'Inclui deslocamento na área de atendimento.',
          priceCents: price,
          durationMin: [60, 120, 180, 240][Math.floor(rand() * 4)]!,
        },
      });
    }
  }
  console.warn(`Demo seed ok: ${COUNT} approved professionals around São Paulo (Av. Paulista).`);
}

await main();
await prisma.$disconnect();
