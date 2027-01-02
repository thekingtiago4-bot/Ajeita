import { type ApiErrorBody, type AuthTokens } from '@ajeita/shared';
import { type StoredTokens, type TokenStore } from './token-store';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static network(): ApiError {
    return new ApiError(0, 'NETWORK', 'Sem conexão. Verifique sua internet e tente de novo.');
  }
}

export interface ApiClientOptions {
  baseUrl: string;
  store: TokenStore;
  fetchImpl?: typeof fetch;
  /** Called when the session can no longer be refreshed (logout everywhere in the UI). */
  onSessionExpired?: () => void;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/**
 * Typed fetch wrapper: attaches the access token, refreshes once on 401 (single-flight, so
 * concurrent requests share one refresh — the API revokes the family on parallel rotation),
 * and normalizes errors to ApiError with the API's stable codes.
 */
export class ApiClient {
  private refreshing: Promise<StoredTokens | null> | null = null;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly opts: ApiClientOptions) {
    this.fetchImpl = opts.fetchImpl ?? ((...args) => fetch(...args));
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>('GET', path);
  }
  post<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    return this.request<T>('POST', path, body, headers);
  }
  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('PATCH', path, body);
  }
  put<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    return this.request<T>('PUT', path, body, headers);
  }
  delete<T = void>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }

  /** Current access token (for the realtime socket handshake); null when signed out. */
  async accessToken(): Promise<string | null> {
    return (await this.opts.store.get())?.accessToken ?? null;
  }

  /** Multipart upload (one file in field "file"). Same auth/refresh behavior as JSON requests. */
  async upload<T>(path: string, form: FormData): Promise<T> {
    return this.request<T>('POST', path, form);
  }

  async request<T>(
    method: Method,
    path: string,
    body?: unknown,
    extra?: Record<string, string>,
  ): Promise<T> {
    const tokens = await this.opts.store.get();
    let res = await this.send(method, path, body, tokens?.accessToken, extra);

    if (res.status === 401 && tokens?.refreshToken) {
      const fresh = await this.refresh(tokens.refreshToken);
      if (!fresh) throw await this.toError(res);
      res = await this.send(method, path, body, fresh.accessToken, extra);
    }
    if (!res.ok) throw await this.toError(res);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  private async send(
    method: Method,
    path: string,
    body: unknown,
    accessToken?: string,
    extra?: Record<string, string>,
  ): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json', ...extra };
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    try {
      return await this.fetchImpl(`${this.opts.baseUrl}/v1${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      });
    } catch {
      throw ApiError.network();
    }
  }

  private refresh(refreshToken: string): Promise<StoredTokens | null> {
    this.refreshing ??= (async () => {
      try {
        const res = await this.send('POST', '/auth/refresh', { refreshToken });
        if (!res.ok) {
          await this.opts.store.clear();
          this.opts.onSessionExpired?.();
          return null;
        }
        const t = (await res.json()) as AuthTokens;
        const next = { accessToken: t.accessToken, refreshToken: t.refreshToken };
        await this.opts.store.set(next);
        return next;
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }

  private async toError(res: Response): Promise<ApiError> {
    try {
      const body = (await res.json()) as Partial<ApiErrorBody>;
      if (body.error)
        return new ApiError(res.status, body.error.code, body.error.message, body.error.details);
    } catch {
      /* non-JSON error body */
    }
    return new ApiError(res.status, 'HTTP_ERROR', 'Algo deu errado. Tente novamente.');
  }
}
