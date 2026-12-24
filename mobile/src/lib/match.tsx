import { createContext, use, useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { api } from './api';
import { MatchConnection, type LiveEvent } from './connection';
import { useSession } from './session';
import type { Prediction } from './types';

export interface Exchange { id: number; question: string; answer: string | null; grounded: boolean; error?: boolean }
interface MatchContext {
  connection: MatchConnection;
  predictions: Prediction[] | null;
  addPrediction(p: Prediction): void;
  exchanges: Exchange[];
  setExchanges: React.Dispatch<React.SetStateAction<Exchange[]>>;
}
const Context = createContext<MatchContext | null>(null);
export const useMatchContext = () => use(Context)!;
export function useMatch() {
  const { connection } = useMatchContext();
  return useSyncExternalStore(connection.subscribe, connection.getState, connection.getState);
}
export function useLiveEvent(fn: (e: LiveEvent) => void) {
  const { connection } = useMatchContext();
  useEffect(() => connection.onEvent(fn), [connection, fn]);
}

export function MatchProvider({ id, children }: { id: string; children: ReactNode }) {
  const { user } = useSession();
  const [connection, setConnection] = useState(() => new MatchConnection(id));
  const [mine, setMine] = useState<{ userId: string; list: Prediction[] } | null>(null);
  const [exchanges, setExchanges] = useState<Exchange[]>([]);

  useEffect(() => {
    // Built inside the effect as well, so a remount never reuses a stopped connection.
    const c = new MatchConnection(id);
    setConnection(c);
    void c.start();
    return () => c.stop();
  }, [id]);

  const userId = user?.id;
  const load = useCallback(() => {
    if (!userId) return;
    api<{ predictions: Prediction[] }>(`/matches/${id}/predictions/me`).then((r) => setMine({ userId, list: r.predictions })).catch(() => {});
  }, [id, userId]);
  useEffect(load, [load]);
  useEffect(() => connection.onEvent((e) => { if (e.type === 'settled') load(); }), [connection, load]);

  const addPrediction = useCallback((p: Prediction) => {
    if (userId) setMine((m) => ({ userId, list: [p, ...(m?.userId === userId ? m.list : []).filter((x) => x.id !== p.id)] }));
  }, [userId]);
  const predictions = userId && mine?.userId === userId ? mine.list : null;
  return <Context value={{ connection, predictions, addPrediction, exchanges, setExchanges }}>{children}</Context>;
}
