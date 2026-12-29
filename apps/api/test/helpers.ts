import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { type ApiErrorBody } from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type Server } from 'node:http';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { loadEnv } from '../src/config/env.js';
import { geoPoint } from '@ajeita/db';
import { TokenService } from '../src/modules/auth/token.service.js';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://ajeita:ajeita_dev@localhost:5432/ajeita_test';

export async function createTestApp(
  overrides: Record<string, string> = {},
): Promise<INestApplication> {
  const env = loadEnv({
    ...process.env,
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: TEST_DATABASE_URL,
    ...overrides,
  });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env)] }).compile();
  const app = configureApp(moduleRef.createNestApplication({ logger: false, rawBody: true }), env);
  await app.init();
  return app;
}

/** Typed accessor (Nest types getHttpServer() as any). */
export function http(app: INestApplication): Server {
  return app.getHttpServer() as Server;
}

/** Wipes all application tables (keeps the migrations table). */
export async function resetDb(app: INestApplication): Promise<void> {
  const db = app.get(PrismaService).db;
  const tables = await db.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'spatial_ref_sys')`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"public"."${t.tablename}"`).join(', ');
  await db.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

let phoneSeq = 0;
/** Unique valid BR mobile per call, e.g. +5511990000001. */
export function nextPhone(): string {
  phoneSeq += 1;
  return `+55119${String(90_000_000 + phoneSeq).padStart(8, '0')}`;
}

/** Typed access to the standard error envelope of a supertest response. */
export function errorOf(res: { body: unknown }): ApiErrorBody['error'] {
  return (res.body as ApiErrorBody).error;
}

/** Creates a user + live session directly in the DB and returns a bearer header value. */
export async function authAs(
  app: INestApplication,
  roles: Array<'CLIENT' | 'PROFESSIONAL' | 'SUPPORT' | 'ADMIN'> = ['CLIENT'],
): Promise<{ userId: string; auth: string }> {
  const db = app.get(PrismaService).db;
  const user = await db.user.create({ data: { phone: nextPhone(), roles, name: 'Teste' } });
  const session = await db.session.create({
    data: {
      userId: user.id,
      family: randomUUID(),
      tokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + 86_400_000),
    },
  });
  const token = app.get(TokenService).signAccess({ id: user.id, roles, sessionId: session.id });
  return { userId: user.id, auth: `Bearer ${token}` };
}

/** Seeds a small catalog slice (resetDb wipes it). */
export async function seedCategories(app: INestApplication): Promise<void> {
  const db = app.get(PrismaService).db;
  const group = await db.serviceGroup.create({ data: { slug: 'g', name: 'Grupo' } });
  await db.serviceCategory.createMany({
    data: [
      {
        slug: 'faxina',
        name: 'Diarista',
        description: 'd',
        icon: 'Broom',
        groupId: group.id,
        startingPriceCents: 15000,
        requiresBackgroundCheck: true,
      },
      {
        slug: 'jardinagem',
        name: 'Jardineiro',
        description: 'd',
        icon: 'Plant',
        groupId: group.id,
        startingPriceCents: 10000,
      },
      {
        slug: 'piscina',
        name: 'Piscineiro',
        description: 'd',
        icon: 'SwimmingPool',
        groupId: group.id,
        startingPriceCents: 12000,
      },
    ],
  });
}

export const FAKE_JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.alloc(256, 7),
]);
export const FAKE_PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(256, 7)]);

/** Inserts an APPROVED professional directly (bypasses onboarding) for search tests. */
export async function createApprovedPro(
  app: INestApplication,
  opts: {
    name: string;
    at: { lat: number; lng: number };
    radiusKm?: number;
    categories: string[];
    ratingSum?: number;
    ratingCount?: number;
    completedJobs?: number;
    status?: 'APPROVED' | 'PENDING_REVIEW' | 'SUSPENDED';
    userStatus?: 'ACTIVE' | 'SUSPENDED';
    packagePriceCents?: number;
  },
): Promise<string> {
  const db = app.get(PrismaService).db;
  const user = await db.user.create({
    data: {
      phone: nextPhone(),
      name: opts.name,
      roles: ['CLIENT', 'PROFESSIONAL'],
      status: opts.userStatus ?? 'ACTIVE',
    },
  });
  const cats = await db.serviceCategory.findMany({ where: { slug: { in: opts.categories } } });
  const p = await db.professionalProfile.create({
    data: {
      userId: user.id,
      displayName: opts.name,
      status: opts.status ?? 'APPROVED',
      verifiedAt: new Date(),
      lastActiveAt: new Date(),
      serviceRadiusM: (opts.radiusKm ?? 10) * 1000,
      ratingSum: opts.ratingSum ?? 0,
      ratingCount: opts.ratingCount ?? 0,
      completedJobs: opts.completedJobs ?? 0,
      documentEncrypted: 'v1.secret',
      documentLast4: '0000',
      categories: { create: cats.map((c) => ({ categoryId: c.id, yearsExperience: 5 })) },
    },
  });
  await db.$executeRaw`UPDATE professional_profiles SET base_location = ${geoPoint(opts.at)} WHERE id = ${p.id}::uuid`;
  if (opts.packagePriceCents && cats[0]) {
    await db.servicePackage.create({
      data: {
        professionalId: p.id,
        categoryId: cats[0].id,
        title: 'Pacote',
        priceCents: opts.packagePriceCents,
        durationMin: 60,
      },
    });
  }
  return p.id;
}

/** Point `km` kilometers north of `from` (good enough at city scale). */
export function northOf(from: { lat: number; lng: number }, km: number) {
  return { lat: from.lat + km / 111.32, lng: from.lng };
}
