import { ApiClient, ApiError } from '../api-client';
import { type StoredTokens, type TokenStore } from '../token-store';

function memoryStore(initial: StoredTokens | null): TokenStore & { value: StoredTokens | null } {
  const s = {
    value: initial,
    get: () => Promise.resolve(s.value),
    set: (t: StoredTokens) => {
      s.value = t;
      return Promise.resolve();
    },
    clear: () => {
      s.value = null;
      return Promise.resolve();
    },
  };
  return s;
}

const json = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) }) as Response;

describe('ApiClient', () => {
  it('sends the bearer token and parses JSON', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(json(200, { id: '1' }));
    const api = new ApiClient({
      baseUrl: 'http://x',
      store: memoryStore({ accessToken: 'A', refreshToken: 'R' }),
      fetchImpl,
    });
    await expect(api.get('/me')).resolves.toEqual({ id: '1' });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://x/v1/me');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer A');
  });

  it('maps the API error envelope to ApiError', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(
        json(422, { error: { code: 'AUTH_PROFILE_REQUIRED', message: 'Informe seu nome' } }),
      );
    const api = new ApiClient({ baseUrl: 'http://x', store: memoryStore(null), fetchImpl });
    await expect(api.post('/auth/otp/verify', {})).rejects.toMatchObject({
      status: 422,
      code: 'AUTH_PROFILE_REQUIRED',
    });
  });

  it('maps network failures to a friendly error', async () => {
    const api = new ApiClient({
      baseUrl: 'http://x',
      store: memoryStore(null),
      fetchImpl: jest.fn().mockRejectedValue(new TypeError('fail')),
    });
    await expect(api.get('/me')).rejects.toEqual(ApiError.network());
  });

  it('refreshes once on 401 and retries, sharing one refresh across concurrent calls', async () => {
    const store = memoryStore({ accessToken: 'old', refreshToken: 'R1' });
    let refreshCalls = 0;
    const fetchImpl = jest.fn((url: string, init: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCalls++;
        return Promise.resolve(
          json(200, { accessToken: 'new', refreshToken: 'R2', accessTokenExpiresIn: 900 }),
        );
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      return Promise.resolve(
        auth === 'Bearer new'
          ? json(200, { ok: true })
          : json(401, { error: { code: 'AUTH_REQUIRED', message: '' } }),
      );
    });
    const api = new ApiClient({
      baseUrl: 'http://x',
      store,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const results = await Promise.all([api.get('/a'), api.get('/b'), api.get('/c')]);
    expect(results).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(refreshCalls).toBe(1);
    expect(store.value).toEqual({ accessToken: 'new', refreshToken: 'R2' });
  });

  it('clears the session and notifies when refresh fails', async () => {
    const store = memoryStore({ accessToken: 'old', refreshToken: 'R1' });
    const onSessionExpired = jest.fn();
    const fetchImpl = jest.fn((url: string) =>
      Promise.resolve(
        url.endsWith('/auth/refresh')
          ? json(401, { error: { code: 'AUTH_REFRESH_REUSED', message: '' } })
          : json(401, { error: { code: 'AUTH_REQUIRED', message: 'Faça login' } }),
      ),
    );
    const api = new ApiClient({
      baseUrl: 'http://x',
      store,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onSessionExpired,
    });
    await expect(api.get('/me')).rejects.toMatchObject({ status: 401, code: 'AUTH_REQUIRED' });
    expect(store.value).toBeNull();
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('returns undefined for 204', async () => {
    const api = new ApiClient({
      baseUrl: 'http://x',
      store: memoryStore(null),
      fetchImpl: jest.fn().mockResolvedValue(json(204, null)),
    });
    await expect(api.delete('/me/addresses/1')).resolves.toBeUndefined();
  });
});
