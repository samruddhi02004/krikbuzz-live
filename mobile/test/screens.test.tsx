import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Home from '../app/index';
import Login from '../app/login';
import MatchScreen from '../app/match/[id]';
import Profile from '../app/profile';
import { applyBall } from '../src/lib/score';
import { SessionProvider } from '../src/lib/session';
import type { Ball, Match } from '../src/lib/types';

/** Renders the phone build of every screen, so code that only runs on iOS or Android is exercised too. */
const { before, after, balls }: { before: Match; after: Match; balls: Ball[] } = require('./recording.json');
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const router = { push: (...a: unknown[]) => mockPush(...a), back: jest.fn(), replace: jest.fn(), canGoBack: () => true };
  return { useRouter: () => router, useLocalSearchParams: () => ({ id: 'demo' }), useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]) };
});
jest.mock('expo-secure-store', () => ({ getItemAsync: jest.fn(async () => null), setItemAsync: jest.fn(async () => {}), deleteItemAsync: jest.fn(async () => {}) }));
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn(async () => {}) }));

let socket: { onmessage?: (e: { data: string }) => void; close(): void; send(): void; readyState: number };
const say = (...ms: unknown[]) => act(async () => { ms.forEach((m) => socket.onmessage?.({ data: JSON.stringify(m) })); });
const user = { id: 'u1', name: 'Asha', email: 'asha@example.com', role: 'fan' };
const replies: Record<string, unknown> = {
  '/auth/signup': { token: 't', user }, '/auth/me': { user }, '/chat': { messages: [] }, '/leaderboard': { leaderboard: [] }, '/predictions/me': { predictions: [] },
  '/ask': { answer: 'Neel Pathare is the top scorer.', grounded: true }, '/matches': { matches: [after], recent: [] },
};
beforeEach(async () => {
  jest.useFakeTimers();
  await AsyncStorage.clear();
  (globalThis as any).WebSocket = function () { socket = { close() {}, send() {}, readyState: 1 }; return socket; };
  (globalThis as any).fetch = jest.fn(async (url: string) => {
    const key = Object.keys(replies).find((k) => url.split('?')[0].endsWith(k));
    return { ok: !!key, status: key ? 200 : 404, json: async () => (key ? replies[key] : { error: 'nope' }) };
  });
});
afterEach(async () => { await cleanup(); jest.useRealTimers(); });

const metrics = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, left: 0, right: 0, bottom: 34 } };
const show = async (ui: ReactNode) => {
  await render(<SafeAreaProvider initialMetrics={metrics}><SessionProvider>{ui}</SessionProvider></SafeAreaProvider>);
  await act(async () => { await jest.advanceTimersByTimeAsync(50); });
};
const press = async (target: any) => { await fireEvent.press(target); await act(async () => { await jest.advanceTimersByTimeAsync(50); }); };

test('home lists the live match and opens it', async () => {
  await show(<Home />);
  await press(screen.getByLabelText(new RegExp(`^${after.title}`)));
  expect(mockPush).toHaveBeenCalledWith(`/match/${after.id}`);
});

test('the match screen plays a whole game on every tab', async () => {
  await show(<MatchScreen />);
  await say({ type: 'snapshot', from: before.lastSeq, lastSeq: before.lastSeq, match: before }, { type: 'ready' });
  let match = before;
  for (const tab of ['Live', 'Scorecard', 'Predict', 'Chat', 'Ask']) {
    await press(screen.getByRole('tab', { name: tab }));
    const from = balls.findIndex((b) => b.seq > match.lastSeq);
    const batch = balls.slice(from, tab === 'Ask' ? undefined : from + 45);
    await say(...batch);
    match = batch.reduce(applyBall, match);
    const now = match.scorecard[match.scorecard.length - 1];
    expect(screen.getByLabelText(`${now.runs} for ${now.wickets}`)).toBeTruthy();
  }
  expect(match.result!.text).toBe(after.result!.text);
  expect(screen.getAllByText(after.result!.text).length).toBeGreaterThan(0);
});

test('signing up checks the form first, then creates the account', async () => {
  await show(<Login />);
  const submit = () => screen.getByRole('button', { name: 'Sign up' });
  await press(submit());
  expect(screen.getByText('Enter your name.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Asha');
  await fireEvent.changeText(screen.getByLabelText('Email'), 'asha@example.com');
  await fireEvent.changeText(screen.getByLabelText('Password'), 'secret123');
  await press(submit());
  expect((globalThis.fetch as jest.Mock).mock.calls.some(([u]) => u.endsWith('/auth/signup'))).toBe(true);
});

test('profile opens for a guest', async () => {
  await show(<Profile />);
  expect(screen.getByText("You're watching as a guest")).toBeTruthy();
});
