/**
 * Search latency benchmark (Sprint 5 acceptance: p95 < 150 ms with 10k professionals).
 * Usage: pnpm --filter @ajeita/api perf:search   (uses TEST_DATABASE_URL and wipes it; not part of CI)
 */
import 'reflect-metadata';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { expect, it } from 'vitest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import { createTestApp, http, resetDb, seedCategories } from '../test/helpers.js';

const N = Number(process.env.PERF_PROS ?? 10_000);
const RUNS = Number(process.env.PERF_RUNS ?? 200);
// PERF_KEEP=1 keeps the seeded rows for EXPLAIN ANALYZE.
const center = { lat: -23.5614, lng: -46.6559 };

async function seed(app: INestApplication) {
  const db = app.get(PrismaService).db;
  await resetDb(app);
  await seedCategories(app);
  // Bulk insert in SQL: users + approved profiles spread over ~40 km around the center.
  await db.$executeRawUnsafe(`
    WITH u AS (
      INSERT INTO users (id, phone, name, roles, updated_at)
      SELECT gen_random_uuid(), '+55119' || lpad(g::text, 8, '0'), 'Pro ' || g, ARRAY['CLIENT','PROFESSIONAL']::"Role"[], now()
      FROM generate_series(1, ${N}) g
      RETURNING id, name
    )
    INSERT INTO professional_profiles (id, user_id, display_name, status, verified_at, service_radius_m,
      rating_sum, rating_count, completed_jobs, base_location, last_active_at, updated_at)
    SELECT gen_random_uuid(), u.id, u.name, 'APPROVED', now(), (5 + floor(random()*25))::int * 1000,
      rc * 4 + floor(random()*rc)::int, rc, rc * 2, 
      ST_SetSRID(ST_MakePoint(${center.lng} + (random()-0.5)*0.8, ${center.lat} + (random()-0.5)*0.8), 4326)::geography,
      now() - (random() * interval '30 days'), now()
    FROM u, LATERAL (SELECT floor(random()*200)::int AS rc) r`);
  await db.$executeRawUnsafe(`
    INSERT INTO professional_categories (professional_id, category_id, years_experience)
    SELECT p.id, c.id, 3 FROM professional_profiles p
    JOIN LATERAL (SELECT id FROM service_categories ORDER BY random() + (p.id::text < 'z')::int LIMIT 2) c ON true`);
  await db.$executeRawUnsafe('ANALYZE');
}

const pct = (sorted: number[], p: number) =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] ?? 0;

it('search p95 < 150 ms', async () => {
  const app = await createTestApp({ THROTTLE_DISABLED: 'true' });
  const t0 = Date.now();
  await seed(app);
  console.log(`seeded ${N} professionals in ${Date.now() - t0} ms`);
  const cases = [
    {},
    { category: 'jardinagem' },
    { category: 'faxina', sort: 'price' },
    { sort: 'rating' },
  ];
  for (let i = 0; i < 10; i++)
    await request(http(app))
      .get('/v1/search/professionals')
      .query({ ...center, ...cases[i % 4] });
  const times: number[] = [];
  let lastTotal = 0;
  for (let i = 0; i < RUNS; i++) {
    const jitter = {
      lat: center.lat + (Math.random() - 0.5) * 0.2,
      lng: center.lng + (Math.random() - 0.5) * 0.2,
    };
    const start = performance.now();
    const res = await request(http(app))
      .get('/v1/search/professionals')
      .query({ ...jitter, ...cases[i % 4] });
    times.push(performance.now() - start);
    if (res.status !== 200) throw new Error(`status ${res.status}`);
    lastTotal = (res.body as { total: number }).total;
  }
  times.sort((a, b) => a - b);
  const report = {
    pros: N,
    runs: RUNS,
    p50: pct(times, 50).toFixed(1),
    p95: pct(times, 95).toFixed(1),
    p99: pct(times, 99).toFixed(1),
    max: (times.at(-1) ?? 0).toFixed(1),
    sampleTotal: lastTotal,
  };
  console.log(JSON.stringify(report));
  if (!process.env.PERF_KEEP) await resetDb(app);
  await app.close();
  expect(pct(times, 95)).toBeLessThan(150);
});
