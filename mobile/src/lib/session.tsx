import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { api, loadServer, setToken, whenExpired } from './api';
import type { User } from './types';

/** Tokens live in the phone's keychain. Browsers have none, so the web build uses local storage. */
const vault = Platform.OS === 'web'
  ? { get: (k: string) => AsyncStorage.getItem(k), set: (k: string, v: string) => AsyncStorage.setItem(k, v), del: (k: string) => AsyncStorage.removeItem(k) }
  : { get: SecureStore.getItemAsync, set: (k: string, v: string) => SecureStore.setItemAsync(k, v), del: SecureStore.deleteItemAsync };
const KEY = 'krikbuzz.session';

interface Session {
  ready: boolean; user: User | null;
  logIn(email: string, password: string): Promise<void>;
  signUp(name: string, email: string, password: string): Promise<void>;
  logOut(): Promise<void>;
}
const Context = createContext<Session | null>(null);
export const useSession = () => use(Context)!;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);

  const keep = useCallback(async (s: { token: string; user: User }) => {
    setToken(s.token);
    setUser(s.user);
    await vault.set(KEY, JSON.stringify(s)).catch(() => {});
  }, []);
  const logOut = useCallback(async () => {
    setToken(null);
    setUser(null);
    await vault.del(KEY).catch(() => {});
  }, []);

  useEffect(() => {
    whenExpired(() => void logOut());
    (async () => {
      await loadServer();
      try {
        const s = JSON.parse((await vault.get(KEY)) ?? 'null');
        if (s?.token) {
          setToken(s.token);
          setUser(s.user);
          // The saved role is only for show. The server checks the real one on every request.
          api<{ user: User }>('/auth/me').then((r) => setUser(r.user)).catch(() => {});
        }
      } catch { /* No saved login. */ }
      setReady(true);
    })();
  }, [logOut]);

  const value = useMemo<Session>(() => ({
    ready, user, logOut,
    logIn: async (email, password) => keep(await api('/auth/login', { email, password })),
    signUp: async (name, email, password) => keep(await api('/auth/signup', { name, email, password })),
  }), [ready, user, logOut, keep]);
  return <Context value={value}>{children}</Context>;
}
