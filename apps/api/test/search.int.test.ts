import { type PublicProfessionalDto, type SearchResultDto } from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import {
  createApprovedPro,
  createTestApp,
  errorOf,
  http,
  northOf,
  resetDb,
  seedCategories,
} from './helpers.js';

const paulista = { lat: -23.5614, lng: -46.6559 };

describe('professional search (integration)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true' });
  });
  beforeEach(async () => {
    await resetDb(app);
    await seedCategories(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const search = async (params: Record<string, string | number>) =>
    (
      await request(http(app))
        .get('/v1/search/professionals')
        .query({ lat: paulista.lat, lng: paulista.lng, ...params })
        .expect(200)
    ).body as SearchResultDto;

  it('returns only approved, active professionals whose own radius covers the client', async () => {
    await createApprovedPro(app, {
      name: 'Perto',
      at: northOf(paulista, 2),
      categories: ['jardinagem'],
    });
    await createApprovedPro(app, {
      name: 'Raio grande',
      at: northOf(paulista, 25),
      radiusKm: 30,
      categories: ['jardinagem'],
    });
    await createApprovedPro(app, {
      name: 'Fora do raio',
      at: northOf(paulista, 12),
      radiusKm: 10,
      categories: ['jardinagem'],
    });
    await createApprovedPro(app, {
      name: 'Pendente',
      at: northOf(paulista, 1),
      categories: ['jardinagem'],
      status: 'PENDING_REVIEW',
    });
    await createApprovedPro(app, {
      name: 'Suspenso',
      at: northOf(paulista, 1),
      categories: ['jardinagem'],
      status: 'SUSPENDED',
    });
    await createApprovedPro(app, {
      name: 'Conta bloqueada',
      at: northOf(paulista, 1),
      categories: ['jardinagem'],
      userStatus: 'SUSPENDED',
    });
    await createApprovedPro(app, {
      name: 'Outra categoria',
      at: northOf(paulista, 1),
      categories: ['piscina'],
    });

    const r = await search({ category: 'jardinagem', sort: 'distance' });
    expect(r.items.map((i) => i.displayName)).toEqual(['Perto', 'Raio grande']);
    expect(r.total).toBe(2);
    expect(r.items[0]).toMatchObject({
      craft: 'Jardineiro',
      verified: true,
      startingPriceCents: 10000,
    });
  });

  it('searches across all categories when none is given', async () => {
    await createApprovedPro(app, {
      name: 'A',
      at: northOf(paulista, 1),
      categories: ['jardinagem'],
    });
    await createApprovedPro(app, { name: 'B', at: northOf(paulista, 2), categories: ['piscina'] });
    expect((await search({})).total).toBe(2);
  });

  it('coarsens distances so a base point cannot be pinpointed', async () => {
    await createApprovedPro(app, {
      name: 'Vizinho',
      at: northOf(paulista, 0.05),
      categories: ['jardinagem'],
    });
    await createApprovedPro(app, {
      name: 'Médio',
      at: northOf(paulista, 2.3),
      categories: ['jardinagem'],
    });
    const r = await search({ sort: 'distance' });
    expect(r.items.map((i) => i.distanceKm)).toEqual([0.5, 2.5]);
    expect(JSON.stringify(r)).not.toMatch(/base_location|-23\.5|documentLast4|phone/);
  });

  it('sorts by rating, price and relevance', async () => {
    await createApprovedPro(app, {
      name: 'Bem avaliado longe',
      at: northOf(paulista, 8),
      categories: ['jardinagem'],
      ratingSum: 495,
      ratingCount: 100,
      completedJobs: 300,
      packagePriceCents: 30000,
    });
    await createApprovedPro(app, {
      name: 'Novo perto',
      at: northOf(paulista, 1),
      categories: ['jardinagem'],
      packagePriceCents: 8000,
    });
    await createApprovedPro(app, {
      name: 'Nota baixa',
      at: northOf(paulista, 2),
      categories: ['jardinagem'],
      ratingSum: 300,
      ratingCount: 100,
      completedJobs: 150,
      packagePriceCents: 12000,
    });

    expect((await search({ sort: 'rating' })).items[0]?.displayName).toBe('Bem avaliado longe');
    expect((await search({ sort: 'price' })).items.map((i) => i.startingPriceCents)).toEqual([
      8000, 12000, 30000,
    ]);
    const relevance = (await search({ sort: 'relevance' })).items.map((i) => i.displayName);
    expect(relevance.at(-1)).toBe('Nota baixa');
  });

  it('paginates with an opaque cursor', async () => {
    for (let i = 0; i < 5; i++)
      await createApprovedPro(app, {
        name: `P${i}`,
        at: northOf(paulista, i + 1),
        categories: ['jardinagem'],
      });
    const first = await search({ sort: 'distance', limit: 2 });
    expect(first.items.map((i) => i.displayName)).toEqual(['P0', 'P1']);
    const second = await search({ sort: 'distance', limit: 2, cursor: first.nextCursor ?? '' });
    expect(second.items.map((i) => i.displayName)).toEqual(['P2', 'P3']);
    const third = await search({ sort: 'distance', limit: 2, cursor: second.nextCursor ?? '' });
    expect(third.nextCursor).toBeNull();
    const bad = await request(http(app))
      .get('/v1/search/professionals')
      .query({ ...paulista, cursor: 'nope' })
      .expect(400);
    expect(errorOf(bad).code).toBe('BAD_CURSOR');
  });

  it('validates coordinates', async () => {
    await request(http(app))
      .get('/v1/search/professionals')
      .query({ lat: 48.85, lng: 2.35 })
      .expect(400);
    await request(http(app)).get('/v1/search/professionals').expect(400);
  });

  it('public profile exposes packages, schedule and published reviews only', async () => {
    const id = await createApprovedPro(app, {
      name: 'Josué',
      at: northOf(paulista, 3),
      categories: ['jardinagem'],
      packagePriceCents: 12000,
    });
    const db = app.get(PrismaService).db;
    await db.availabilitySlot.create({
      data: { professionalId: id, weekday: 1, startMinute: 480, endMinute: 720 },
    });
    const res = await request(http(app)).get(`/v1/professionals/${id}`).query(paulista).expect(200);
    const p = res.body as PublicProfessionalDto;
    expect(p).toMatchObject({
      displayName: 'Josué',
      verified: true,
      distanceKm: 3,
      availability: [{ weekday: 1, startMinute: 480, endMinute: 720 }],
    });
    expect(p.packages).toHaveLength(1);
    expect(p.reviews).toEqual([]);
    expect(JSON.stringify(p)).not.toMatch(
      /documentLast4|documentEncrypted|phone|userId|v1\.secret/,
    );
  });

  it('hides non-approved profiles', async () => {
    const id = await createApprovedPro(app, {
      name: 'Pendente',
      at: paulista,
      categories: ['jardinagem'],
      status: 'PENDING_REVIEW',
    });
    const res = await request(http(app)).get(`/v1/professionals/${id}`).expect(404);
    expect(errorOf(res).code).toBe('PROFESSIONAL_NOT_FOUND');
  });
});
