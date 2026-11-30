import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Platform } from 'react-native';
import { useAuth } from '@/features/auth/AuthProvider';

export type AppMode = 'client' | 'pro';

interface ModeContextValue {
  mode: AppMode;
  canUsePro: boolean;
  setMode: (mode: AppMode) => void;
}

const ModeContext = createContext<ModeContextValue | null>(null);
const KEY = 'ajeita.mode.v1';

const persist = {
  get: (): Promise<string | null> =>
    Platform.OS === 'web' ? Promise.resolve(null) : SecureStore.getItemAsync(KEY),
  set: (v: string): Promise<void> =>
    Platform.OS === 'web' ? Promise.resolve() : SecureStore.setItemAsync(KEY, v),
};

/** Client/Professional mode (DEC-002). Pro mode requires the PROFESSIONAL role (granted on approval). */
export function ModeProvider({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  const canUsePro = !!me?.roles.includes('PROFESSIONAL');
  const [stored, setStored] = useState<AppMode>('client');

  useEffect(() => {
    void persist.get().then((v) => {
      if (v === 'pro' || v === 'client') setStored(v);
    });
  }, []);

  const setMode = useCallback((m: AppMode) => {
    setStored(m);
    void persist.set(m);
  }, []);

  const mode: AppMode = stored === 'pro' && canUsePro ? 'pro' : 'client';
  const value = useMemo(() => ({ mode, canUsePro, setMode }), [mode, canUsePro, setMode]);
  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>;
}

export function useMode(): ModeContextValue {
  const ctx = useContext(ModeContext);
  if (!ctx) throw new Error('useMode must be used inside ModeProvider');
  return ctx;
}
