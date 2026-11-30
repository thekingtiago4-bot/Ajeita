import { type ProProfileDto, type ServicePackageDto } from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/modules/prisma/prisma.service.js';
import {
  authAs,
  createTestApp,
  errorOf,
  FAKE_JPEG,
  FAKE_PDF,
  http,
  resetDb,
  seedCategories,
} from './helpers.js';

const identity = {
  displayName: 'Josué Reparos',
  bio: 'Pequenos reparos com capricho.',
  cpf: '529.982.247-25',
  birthDate: '1985-05-10',
  categories: [{ slug: 'jardinagem', yearsExperience: 8 }],
  baseLocation: { lat: -23.5614, lng: -46.6559 },
  serviceRadiusKm: 10,
};

describe('professional onboarding & review (integration)', () => {
  let app: INestApplication;
  const storageDir = mkdtempSync(join(tmpdir(), 'ajeita-kyc-'));

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true', STORAGE_DIR: storageDir });
  });
  beforeEach(async () => {
    await resetDb(app);
    await seedCategories(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const api = () => request(http(app));
  const upload = (auth: string, kind: string, buf: Buffer, name = 'f.jpg') =>
    api().post(`/v1/pro/documents/${kind}`).set('Authorization', auth).attach('file', buf, name);

  /** Creates a complete profile ready to submit. */
  const readyPro = async (overrides: object = {}) => {
    const u = await authAs(app);
    await api().post('/v1/pro/profile').set('Authorization', u.auth).expect(200);
    await api()
      .patch('/v1/pro/profile')
      .set('Authorization', u.auth)
      .send({ ...identity, ...overrides })
      .expect(200);
    await upload(u.auth, 'document', FAKE_JPEG).expect(200);
    await upload(u.auth, 'selfie', FAKE_JPEG).expect(200);
    return u;
  };

  it('starts a draft idempotently; 404 before starting', async () => {
    const u = await authAs(app);
    const before = await api().get('/v1/pro/profile').set('Authorization', u.auth).expect(404);
    expect(errorOf(before).code).toBe('PRO_PROFILE_NOT_FOUND');
    const a = (await api().post('/v1/pro/profile').set('Authorization', u.auth).expect(200))
      .body as ProProfileDto;
    const b = (await api().post('/v1/pro/profile').set('Authorization', u.auth).expect(200))
      .body as ProProfileDto;
    expect(a.id).toBe(b.id);
    expect(a.status).toBe('DRAFT');
    expect(a.checklist.every((s) => !s.done)).toBe(true);
  });

  it('completes onboarding, encrypts the CPF and submits for review', async () => {
    const u = await readyPro();
    const profile = (await api().get('/v1/pro/profile').set('Authorization', u.auth).expect(200))
      .body as ProProfileDto;
    expect(profile).toMatchObject({
      cpfLast4: '4725',
      birthDate: '1985-05-10',
      serviceRadiusKm: 10,
      documents: { DOCUMENT: true, SELFIE: true, BACKGROUND_CHECK: false },
    });
    expect(profile.baseLocation?.lat).toBeCloseTo(-23.5614, 4);
    expect(profile.checklist.every((s) => s.done)).toBe(true);

    const row = await app
      .get(PrismaService)
      .db.professionalProfile.findFirstOrThrow({ where: { userId: u.userId } });
    expect(row.documentEncrypted).toMatch(/^v1\./);
    expect(row.documentEncrypted).not.toContain('52998224725');
    expect(JSON.stringify(profile)).not.toContain('52998224725');

    const sub = (
      await api().post('/v1/pro/profile/submit').set('Authorization', u.auth).expect(200)
    ).body as ProProfileDto;
    expect(sub.status).toBe('PENDING_REVIEW');
  });

  it('refuses incomplete submissions and requires background check for in-home services', async () => {
    const u = await readyPro({ categories: [{ slug: 'faxina' }] });
    const res = await api().post('/v1/pro/profile/submit').set('Authorization', u.auth).expect(422);
    expect(errorOf(res)).toMatchObject({
      code: 'PRO_PROFILE_INCOMPLETE',
      details: { missing: ['Certidão de antecedentes'] },
    });
    await upload(u.auth, 'background-check', FAKE_PDF, 'certidao.pdf').expect(200);
    await api().post('/v1/pro/profile/submit').set('Authorization', u.auth).expect(200);
  });

  it('locks identity while under review', async () => {
    const u = await readyPro();
    await api().post('/v1/pro/profile/submit').set('Authorization', u.auth).expect(200);
    const patch = await api()
      .patch('/v1/pro/profile')
      .set('Authorization', u.auth)
      .send({ bio: 'novo' })
      .expect(409);
    expect(errorOf(patch).code).toBe('PRO_PROFILE_LOCKED');
    await upload(u.auth, 'selfie', FAKE_JPEG).expect(409);
  });

  it('prevents the same CPF on two accounts', async () => {
    await readyPro();
    const other = await authAs(app);
    await api().post('/v1/pro/profile').set('Authorization', other.auth).expect(200);
    const res = await api()
      .patch('/v1/pro/profile')
      .set('Authorization', other.auth)
      .send({ cpf: '52998224725' })
      .expect(409);
    expect(errorOf(res).code).toBe('PRO_DOCUMENT_IN_USE');
  });

  it('validates uploads by content, size and kind', async () => {
    const u = await authAs(app);
    await api().post('/v1/pro/profile').set('Authorization', u.auth).expect(200);
    const php = await upload(
      u.auth,
      'selfie',
      Buffer.from('<?php system($_GET["c"]); ?>'.padEnd(64)),
      'selfie.jpg',
    ).expect(415);
    expect(errorOf(php).code).toBe('UPLOAD_INVALID_TYPE');
    await upload(u.auth, 'selfie', FAKE_PDF, 'selfie.pdf').expect(415);
    const big = Buffer.concat([FAKE_JPEG, Buffer.alloc(8 * 1024 * 1024)]);
    const tooBig = await upload(u.auth, 'document', big).expect(413);
    expect(errorOf(tooBig).code).toBe('UPLOAD_TOO_LARGE');
    await upload(u.auth, 'passport', FAKE_JPEG).expect(400);
    await api().post('/v1/pro/documents/selfie').set('Authorization', u.auth).expect(400);
  });

  it('admin approves: grants PROFESSIONAL role and audits; clients cannot review', async () => {
    const pro = await readyPro();
    const profile = (
      await api().post('/v1/pro/profile/submit').set('Authorization', pro.auth).expect(200)
    ).body as ProProfileDto;
    const admin = await authAs(app, ['ADMIN']);
    const client = await authAs(app);

    await api().get('/v1/admin/professionals').set('Authorization', client.auth).expect(403);
    await api()
      .post(`/v1/admin/professionals/${profile.id}/approve`)
      .set('Authorization', client.auth)
      .expect(403);
    await api()
      .get(`/v1/admin/professionals/${profile.id}/documents/selfie`)
      .set('Authorization', pro.auth)
      .expect(403);

    const queue = (
      await api().get('/v1/admin/professionals').set('Authorization', admin.auth).expect(200)
    ).body as Array<{ id: string }>;
    expect(queue.map((q) => q.id)).toEqual([profile.id]);

    const doc = await api()
      .get(`/v1/admin/professionals/${profile.id}/documents/selfie`)
      .set('Authorization', admin.auth)
      .expect(200);
    expect(doc.headers['content-type']).toBe('image/jpeg');
    expect(doc.headers['cache-control']).toBe('no-store');

    const approved = (
      await api()
        .post(`/v1/admin/professionals/${profile.id}/approve`)
        .set('Authorization', admin.auth)
        .expect(200)
    ).body as ProProfileDto;
    expect(approved.status).toBe('APPROVED');
    expect(approved.verifiedAt).not.toBeNull();

    const db = app.get(PrismaService).db;
    const user = await db.user.findUniqueOrThrow({ where: { id: pro.userId } });
    expect(user.roles).toEqual(['CLIENT', 'PROFESSIONAL']);
    const actions = (
      await db.auditLog.findMany({ where: { entityId: profile.id }, orderBy: { at: 'asc' } })
    ).map((a) => a.action);
    expect(actions).toEqual(['kyc.view', 'professional.approve']);

    const again = await api()
      .post(`/v1/admin/professionals/${profile.id}/approve`)
      .set('Authorization', admin.auth)
      .expect(409);
    expect(errorOf(again).code).toBe('PRO_NOT_PENDING');
  });

  it('rejection returns the profile to editing and allows resubmission', async () => {
    const pro = await readyPro();
    const { id } = (await api().post('/v1/pro/profile/submit').set('Authorization', pro.auth))
      .body as ProProfileDto;
    const admin = await authAs(app, ['SUPPORT']);
    await api()
      .post(`/v1/admin/professionals/${id}/reject`)
      .set('Authorization', admin.auth)
      .send({ reason: 'x' })
      .expect(400);
    const rejected = (
      await api()
        .post(`/v1/admin/professionals/${id}/reject`)
        .set('Authorization', admin.auth)
        .send({ reason: 'Selfie sem nitidez.' })
        .expect(200)
    ).body as ProProfileDto;
    expect(rejected).toMatchObject({ status: 'REJECTED', rejectionReason: 'Selfie sem nitidez.' });

    await upload(pro.auth, 'selfie', FAKE_JPEG).expect(200);
    const edited = (
      await api()
        .patch('/v1/pro/profile')
        .set('Authorization', pro.auth)
        .send({ bio: 'Nova foto enviada.' })
        .expect(200)
    ).body as ProProfileDto;
    expect(edited.status).toBe('DRAFT');
    await api().post('/v1/pro/profile/submit').set('Authorization', pro.auth).expect(200);
  });

  it('approved professionals can tune presentation but not identity', async () => {
    const pro = await readyPro();
    const { id } = (await api().post('/v1/pro/profile/submit').set('Authorization', pro.auth))
      .body as ProProfileDto;
    const admin = await authAs(app, ['ADMIN']);
    await api()
      .post(`/v1/admin/professionals/${id}/approve`)
      .set('Authorization', admin.auth)
      .expect(200);
    await api()
      .patch('/v1/pro/profile')
      .set('Authorization', pro.auth)
      .send({ bio: 'Atendo sábados.', serviceRadiusKm: 20 })
      .expect(200);
    await api()
      .patch('/v1/pro/profile')
      .set('Authorization', pro.auth)
      .send({ cpf: '11144477735' })
      .expect(409);
  });

  it('manages weekly availability and rejects overlaps', async () => {
    const pro = await readyPro();
    const slots = [
      { weekday: 1, startMinute: 480, endMinute: 720 },
      { weekday: 1, startMinute: 780, endMinute: 1080 },
      { weekday: 6, startMinute: 480, endMinute: 720 },
    ];
    const saved = (
      await api()
        .put('/v1/pro/availability')
        .set('Authorization', pro.auth)
        .send({ slots })
        .expect(200)
    ).body as unknown[];
    expect(saved).toEqual(slots);
    await api()
      .put('/v1/pro/availability')
      .set('Authorization', pro.auth)
      .send({ slots: [...slots, { weekday: 1, startMinute: 600, endMinute: 900 }] })
      .expect(400);
    expect((await api().get('/v1/pro/availability').set('Authorization', pro.auth)).body).toEqual(
      slots,
    );
  });

  it('manages packages only for offered services and only for the owner', async () => {
    const pro = await readyPro();
    const pkg = {
      categorySlug: 'jardinagem',
      title: 'Corte de grama até 100 m²',
      priceCents: 12000,
      durationMin: 120,
    };
    await api()
      .post('/v1/pro/packages')
      .set('Authorization', pro.auth)
      .send({ ...pkg, categorySlug: 'piscina' })
      .expect(400);
    const created = (
      await api().post('/v1/pro/packages').set('Authorization', pro.auth).send(pkg).expect(201)
    ).body as ServicePackageDto;
    expect(created).toMatchObject({ ...pkg, active: true });

    const intruder = await readyPro({ cpf: '11144477735' });
    await api()
      .patch(`/v1/pro/packages/${created.id}`)
      .set('Authorization', intruder.auth)
      .send({ priceCents: 1000 })
      .expect(404);
    await api()
      .delete(`/v1/pro/packages/${created.id}`)
      .set('Authorization', intruder.auth)
      .expect(404);

    const updated = (
      await api()
        .patch(`/v1/pro/packages/${created.id}`)
        .set('Authorization', pro.auth)
        .send({ priceCents: 13500, active: false })
        .expect(200)
    ).body as ServicePackageDto;
    expect(updated).toMatchObject({ priceCents: 13500, active: false });
    await api().delete(`/v1/pro/packages/${created.id}`).set('Authorization', pro.auth).expect(204);
    expect((await api().get('/v1/pro/packages').set('Authorization', pro.auth)).body).toEqual([]);
  });
});
