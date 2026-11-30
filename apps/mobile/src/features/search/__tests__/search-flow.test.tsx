import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';

jest.mock('expo-secure-store', () => {
  const mem = new Map<string, string>();
  return {
    __mem: mem,
    getItemAsync: jest.fn((k: string) => Promise.resolve(mem.get(k) ?? null)),
    setItemAsync: jest.fn((k: string, v: string) => {
      mem.set(k, v);
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((k: string) => {
      mem.delete(k);
      return Promise.resolve();
    }),
  };
});
jest.mock('expo-font', () => ({
  ...jest.requireActual<object>('expo-font'),
  useFonts: () => [true, null],
}));

const json = (status: number, body: unknown) =>
  Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(body) } as Response);

const address = (approximate: boolean) => ({
  id: 'a1',
  label: 'Casa',
  zip: '01310-100',
  street: 'Av. Paulista',
  number: '1000',
  complement: null,
  district: 'Bela Vista',
  city: 'São Paulo',
  state: 'SP',
  location: { lat: -23.56, lng: -46.65 },
  locationApproximate: approximate,
  isDefault: true,
});
const card = (id: string, name: string) => ({
  id,
  displayName: name,
  avatarUrl: null,
  verified: true,
  craft: 'Jardineiro',
  distanceKm: 2.5,
  ratingSum: 470,
  ratingCount: 100,
  completedJobs: 210,
  startingPriceCents: 11000,
});

function setup(opts: { approximate?: boolean; results: ReturnType<typeof card>[] }) {
  const mem = jest.requireMock<{ __mem: Map<string, string> }>('expo-secure-store').__mem;
  mem.clear();
  mem.set('ajeita.session.v1', JSON.stringify({ accessToken: 'A', refreshToken: 'R'.repeat(43) }));
  const urls: string[] = [];
  globalThis.fetch = jest.fn((url: string) => {
    urls.push(url);
    if (url.endsWith('/me'))
      return json(200, {
        id: 'u1',
        phone: '+5511987654321',
        name: 'Carla Souza',
        email: null,
        roles: ['CLIENT'],
        createdAt: '',
      });
    if (url.endsWith('/me/addresses')) return json(200, [address(opts.approximate ?? false)]);
    if (url.endsWith('/catalog/categories'))
      return json(200, [
        {
          slug: 'jardinagem',
          name: 'Jardineiro',
          description: 'Jardins',
          icon: 'Plant',
          mode: 'SCHEDULED',
          group: { slug: 'g', name: 'Área externa' },
        },
      ]);
    if (url.includes('/search/professionals'))
      return json(200, { items: opts.results, nextCursor: null, total: opts.results.length });
    if (url.includes('/pro/profile'))
      return json(404, { error: { code: 'PRO_PROFILE_NOT_FOUND', message: '' } });
    return json(404, { error: { code: 'NOT_FOUND', message: '' } });
  }) as unknown as typeof fetch;
  return urls;
}

describe('search (router + API contract)', () => {
  it('home and category show real results around the default address', async () => {
    const urls = setup({ results: [card('p1', 'Rita Valença'), card('p2', 'Gilmar Moura')] });
    await renderRouter('./app', { initialUrl: '/' });
    expect(await screen.findByText('Rita Valença')).toBeOnTheScreen();
    expect(
      urls.some((u) =>
        u.includes('/search/professionals?lat=-23.56&lng=-46.65&sort=relevance&limit=3'),
      ),
    ).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Jardineiro' }));
    expect(await screen.findByText('2 profissionais atendem seu endereço')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Menor preço' }));
    expect(urls.some((u) => u.includes('category=jardinagem&sort=price'))).toBe(true);
  });

  it('explains when nobody serves the region yet', async () => {
    setup({ results: [] });
    await renderRouter('./app', { initialUrl: '/category/jardinagem' });
    expect(await screen.findByText('Ainda não há profissionais aqui')).toBeOnTheScreen();
  });

  it('warns that distances are approximate for city-level addresses', async () => {
    setup({ approximate: true, results: [card('p1', 'Rita Valença')] });
    await renderRouter('./app', { initialUrl: '/category/jardinagem' });
    expect(await screen.findByText(/Distâncias aproximadas/)).toBeOnTheScreen();
  });
});
