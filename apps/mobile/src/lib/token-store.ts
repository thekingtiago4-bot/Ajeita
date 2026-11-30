import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export interface StoredTokens {
  accessToken: string;
  refreshToken: string;
}

export interface TokenStore {
  get(): Promise<StoredTokens | null>;
  set(tokens: StoredTokens): Promise<void>;
  clear(): Promise<void>;
}

const KEY = 'ajeita.session.v1';

/**
 * Native: Android Keystore-backed SecureStore.
 * Web (dev previews only): memory — never persist refresh tokens in localStorage.
 */
export function createTokenStore(): TokenStore {
  if (Platform.OS === 'web') {
    let mem: StoredTokens | null = null;
    return {
      get: () => Promise.resolve(mem),
      set: (t) => {
        mem = t;
        return Promise.resolve();
      },
      clear: () => {
        mem = null;
        return Promise.resolve();
      },
    };
  }
  return {
    async get() {
      const raw = await SecureStore.getItemAsync(KEY);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as Partial<StoredTokens>;
        return parsed.accessToken && parsed.refreshToken
          ? { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken }
          : null;
      } catch {
        return null;
      }
    },
    set: (t) => SecureStore.setItemAsync(KEY, JSON.stringify(t)),
    clear: () => SecureStore.deleteItemAsync(KEY),
  };
}
