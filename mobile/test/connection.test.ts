import AsyncStorage from '@react-native-async-storage/async-storage';
import { MatchConnection } from '../src/lib/connection';
import { applyBall, buildFeed } from '../src/lib/score';
import type { Ball, Match } from '../src/lib/types';

/** Recorded from the real server: one full game, the match before it and the match after it. */
const recording: { before: Match; after: Match; balls: Ball[] } = require('./recording.json');
const { before, after, balls } = recording;

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 1;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor(readonly url: string) { FakeSocket.all.push(this); }
  close() {}
  send() {}
  say(m: unknown) { this.onmessage?.({ data: JSON.stringify(m) }); }
  static get last() { return FakeSocket.all[FakeSocket.all.length - 1]; }
}
const flush = async () => { for (let k = 0; k < 10; k++) await Promise.resolve(); };
const at = (n: number) => balls.slice(0, n).reduce(applyBall, before);

beforeEach(async () => {
  jest.useFakeTimers();
  FakeSocket.all = [];
  (globalThis as any).WebSocket = FakeSocket;
  (globalThis as any).fetch = jest.fn(async () => { throw new Error('offline'); });
  await AsyncStorage.clear();
});
afterEach(() => jest.useRealTimers());

async function open(n: number) {
  const c = new MatchConnection('demo');
  void c.start();
  await flush();
  const match = at(n);
  FakeSocket.last.say({ type: 'snapshot', from: Math.max(before.lastSeq, match.lastSeq - 20), lastSeq: match.lastSeq, match });
  balls.slice(Math.max(0, n - 20), n).forEach((b) => FakeSocket.last.say(b));
  FakeSocket.last.say({ type: 'ready' });
  return c;
}

test('folding every ball gives exactly the scorecard the server has', () => {
  const mine = balls.reduce(applyBall, before);
  expect(mine.scorecard).toEqual(after.scorecard);
  expect(mine.scores).toEqual(after.scores);
  expect(mine.nextOver).toEqual(after.nextOver);
  expect([mine.game, mine.result, mine.lastSeq]).toEqual([after.game, after.result, after.lastSeq]);
});

test('a repeated or older ball changes nothing', () => {
  const m = at(10);
  expect(applyBall(m, balls[9])).toBe(m);
  expect(applyBall(m, balls[2])).toBe(m);
});

test('a dropped connection asks for everything after the last ball and joins it up without a gap', async () => {
  const c = await open(30);
  expect(c.state.status).toBe('live');
  FakeSocket.last.onclose!();
  expect(c.state.status).toBe('offline');
  expect(c.state.match!.lastSeq).toBe(balls[29].seq); // the score stays on screen
  jest.advanceTimersByTime(2000);
  expect(FakeSocket.all).toHaveLength(2);
  expect(FakeSocket.last.url).toContain(`since=${balls[29].seq}`);
  expect(FakeSocket.last.url).not.toContain('recent');
  const now = at(45);
  FakeSocket.last.say({ type: 'snapshot', from: balls[29].seq, lastSeq: now.lastSeq, match: now });
  balls.slice(30, 45).forEach((b) => FakeSocket.last.say(b));
  FakeSocket.last.say({ type: 'ready' });
  FakeSocket.last.say(balls[45]);
  expect(c.state.balls.map((b) => b.seq)).toEqual(balls.slice(10, 46).map((b) => b.seq));
  expect(c.state.match!.scorecard).toEqual(at(46).scorecard);
  c.stop();
});

test('a silent connection is replaced', async () => {
  const c = await open(5);
  jest.advanceTimersByTime(13_000);
  expect(c.state.status).toBe('offline');
  jest.advanceTimersByTime(2000);
  expect(FakeSocket.all.length).toBeGreaterThan(1);
  c.stop();
});

test('the last scorecard opens with no network', async () => {
  const c = await open(40);
  c.stop();
  await flush();
  const again = new MatchConnection('demo');
  void again.start();
  await flush();
  expect(again.state.match!.scorecard).toEqual(at(40).scorecard);
  expect(again.state.savedAt).not.toBeNull();
  expect(FakeSocket.last.url).toContain(`since=${balls[39].seq}`);
  again.stop();
});

test('a reset server clears the old feed instead of mixing two matches', async () => {
  const c = await open(40);
  FakeSocket.last.onclose!();
  jest.advanceTimersByTime(2000);
  FakeSocket.last.say({ type: 'snapshot', from: before.lastSeq, lastSeq: balls[2].seq, match: at(3) });
  balls.slice(0, 3).forEach((b) => FakeSocket.last.say(b));
  FakeSocket.last.say({ type: 'ready' });
  expect(c.state.balls.map((b) => b.seq)).toEqual(balls.slice(0, 3).map((b) => b.seq));
  c.stop();
});

test('the feed puts each over heading above its balls, newest first', () => {
  const feed = buildFeed(balls, 'all');
  expect(feed[0].kind).toBe('innings');
  expect(feed.filter((i) => i.kind === 'ball')).toHaveLength(balls.length);
  expect(buildFeed(balls, 'wickets').filter((i) => i.kind === 'ball')).toHaveLength(balls.filter((b) => b.isWicket).length);
});
