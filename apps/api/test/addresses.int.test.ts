import { type AddressDto } from '@ajeita/shared';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authAs, createTestApp, errorOf, http, resetDb } from './helpers.js';

const paulista = {
  label: 'Casa',
  zip: '01310100',
  street: 'Av. Paulista',
  number: '1000',
  district: 'Bela Vista',
  city: 'São Paulo',
  state: 'sp',
  location: { lat: -23.5614, lng: -46.6559 },
};

describe('addresses (integration)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_DISABLED: 'true' });
  });
  beforeEach(async () => {
    await resetDb(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const create = async (auth: string, body: object = paulista) =>
    (
      await request(http(app))
        .post('/v1/me/addresses')
        .set('Authorization', auth)
        .send(body)
        .expect(201)
    ).body as AddressDto;

  it('creates an address with a PostGIS point and makes the first one default', async () => {
    const { auth } = await authAs(app);
    const a = await create(auth);
    expect(a).toMatchObject({ zip: '01310-100', state: 'SP', isDefault: true });
    expect(a.location?.lat).toBeCloseTo(-23.5614, 4);
    expect(a.location?.lng).toBeCloseTo(-46.6559, 4);
  });

  it('geocodes addresses without GPS to an approximate city point', async () => {
    const { auth } = await authAs(app);
    const { location: _omit, ...rest } = paulista;
    const approx = await create(auth, rest);
    expect(approx.locationApproximate).toBe(true);
    expect(approx.location?.lat).toBeCloseTo(-23.55, 1);
    const gps = await create(auth, paulista);
    expect(gps.locationApproximate).toBe(false);
    const unknown = await create(auth, { ...rest, city: 'Cidade Sem Cadastro' });
    expect(unknown).toMatchObject({ location: null, locationApproximate: false });
  });

  it('keeps exactly one default address', async () => {
    const { auth } = await authAs(app);
    const first = await create(auth);
    const second = await create(auth, { ...paulista, label: 'Trabalho', isDefault: true });
    const list = (
      await request(http(app)).get('/v1/me/addresses').set('Authorization', auth).expect(200)
    ).body as AddressDto[];
    expect(list.filter((a) => a.isDefault).map((a) => a.id)).toEqual([second.id]);

    await request(http(app))
      .patch(`/v1/me/addresses/${first.id}`)
      .set('Authorization', auth)
      .send({ isDefault: true })
      .expect(200);
    await request(http(app))
      .delete(`/v1/me/addresses/${first.id}`)
      .set('Authorization', auth)
      .expect(204);
    const after = (await request(http(app)).get('/v1/me/addresses').set('Authorization', auth))
      .body as AddressDto[];
    expect(after).toHaveLength(1);
    expect(after[0]?.isDefault).toBe(true);
  });

  it('validates input with pt-BR messages', async () => {
    const { auth } = await authAs(app);
    const res = await request(http(app))
      .post('/v1/me/addresses')
      .set('Authorization', auth)
      .send({ ...paulista, zip: '123' })
      .expect(400);
    expect(errorOf(res).message).toBe('CEP deve ter 8 dígitos.');
  });

  it('enforces the per-user limit', async () => {
    const { auth } = await authAs(app);
    for (let i = 0; i < 10; i++) await create(auth, { ...paulista, label: `E${i}` });
    const res = await request(http(app))
      .post('/v1/me/addresses')
      .set('Authorization', auth)
      .send(paulista)
      .expect(409);
    expect(errorOf(res).code).toBe('ADDRESS_LIMIT');
  });

  it("never exposes or modifies another user's addresses (IDOR)", async () => {
    const owner = await authAs(app);
    const intruder = await authAs(app);
    const a = await create(owner.auth);

    const list = (
      await request(http(app)).get('/v1/me/addresses').set('Authorization', intruder.auth)
    ).body as AddressDto[];
    expect(list).toEqual([]);
    await request(http(app))
      .patch(`/v1/me/addresses/${a.id}`)
      .set('Authorization', intruder.auth)
      .send({ street: 'Rua Invasora' })
      .expect(404);
    await request(http(app))
      .delete(`/v1/me/addresses/${a.id}`)
      .set('Authorization', intruder.auth)
      .expect(404);

    const ownerList = (
      await request(http(app)).get('/v1/me/addresses').set('Authorization', owner.auth)
    ).body as AddressDto[];
    expect(ownerList[0]?.street).toBe('Av. Paulista');
  });

  it('rejects malformed ids and unauthenticated access', async () => {
    const { auth } = await authAs(app);
    await request(http(app))
      .delete('/v1/me/addresses/not-a-uuid')
      .set('Authorization', auth)
      .expect(400);
    await request(http(app)).get('/v1/me/addresses').expect(401);
  });
});
