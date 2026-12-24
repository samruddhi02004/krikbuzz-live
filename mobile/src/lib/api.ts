import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

function guessServer(): string {
  const fixed = process.env.EXPO_PUBLIC_API_URL;
  if (fixed) return fixed.replace(/\/$/, '');
  if (Platform.OS === 'web') {
    // The server also hosts the web build. `expo start --web` runs on its own port instead.
    return __DEV__ ? `http://${window.location.hostname}:4000` : window.location.origin;
  }
  // In development the phone already knows the computer's address: it loaded the app from it.
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  return `http://${host ?? 'localhost'}:4000`;
}

const KEY = 'krikbuzz.server';
export const defaultServer = guessServer();
let server = defaultServer;
export const getServer = () => server;
export async function loadServer() { server = (await AsyncStorage.getItem(KEY).catch(() => null)) || defaultServer; }
export async function setServer(url: string | null) {
  server = url ? url.replace(/\/+$/, '') : defaultServer;
  await (url ? AsyncStorage.setItem(KEY, server) : AsyncStorage.removeItem(KEY));
}
export const socketUrl = (path: string) => server.replace(/^http/, 'ws') + path;

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = '', public retryAfterMs = 0, public field = '') { super(message); }
}

let token: string | null = null;
let onExpired: () => void = () => {};
export const setToken = (t: string | null) => { token = t; };
export const whenExpired = (fn: () => void) => { onExpired = fn; };

export async function api<T>(path: string, body?: unknown): Promise<T> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 15_000);
  const sent = token;
  let res: Response;
  try {
    res = await fetch(`${server}/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(sent ? { Authorization: `Bearer ${sent}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: abort.signal,
    });
  } catch {
    if (abort.signal.aborted) throw new ApiError(0, 'The server is taking a while to answer. Try again in a moment.', 'timeout');
    throw new ApiError(0, 'Can\'t reach the server. Check your connection and try again.', 'network');
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => null);
  if (res.ok && data) return data as T;
  if (res.status === 401 && sent && sent === token && !path.startsWith('/auth/login')) onExpired();
  throw new ApiError(res.status, data?.error ?? 'Something went wrong. Try again.', data?.code, data?.retryAfterMs, data?.field);
}
