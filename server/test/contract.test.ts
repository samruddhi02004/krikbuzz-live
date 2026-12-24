import { createServer } from 'node:http';
import { afterAll, beforeAll, expect, test } from 'vitest';
import WebSocket from 'ws';
import { createApp } from '../src/app.ts';
import { config } from '../src/config.ts';
import { Llm } from '../src/llm.ts';

let app: Awaited<ReturnType<typeof createApp>>;
let base: string, wsBase: string, admin: string, fan: string, fanId: string;
let model: (system: string, input: any) => unknown = () => ({});
let stub: ReturnType<typeof createServer>;

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() as any };
}
const bowl = (balls = 1, outcome?: string, id = 'demo') => call('POST', `/api/matches/${id}/simulate`, { balls, outcome }, admin);
const match = async () => (await call('GET', '/api/matches/demo')).body.match;
async function signup(name: string) {
  const r = await call('POST', '/api/auth/signup', { email: `${name}-${Math.random().toString(36).slice(2)}@example.com`, password: 'secret123', name });
  return r.body as { token: string; user: { id: string } };
}
function connect(query: string) {
  const ws = new WebSocket(`${wsBase}/ws?${query}`);
  const messages: any[] = [];
  ws.on('message', (d) => messages.push(JSON.parse(String(d))));
  const until = async (pred: (m: any) => boolean) => {
    for (let k = 0; k < 300; k++) { const hit = messages.find(pred); if (hit) return hit; await new Promise((r) => setTimeout(r, 10)); }
    throw new Error('Timed out waiting for a message');
  };
  return { ws, messages, until, balls: () => messages.filter((m) => m.type === 'ball').map((m) => m.seq) };
}

beforeAll(async () => {
  stub = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      const [sys, usr] = JSON.parse(raw).messages;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: '```json\n' + JSON.stringify(model(sys.content, JSON.parse(usr.content))) + '\n```' } }] }));
    });
  });
  await new Promise<void>((r) => stub.listen(0, r));
  // The ball clock is parked for an hour: each test bowls exactly the balls it needs.
  app = await createApp({ ...config, databaseUrl: process.env.TEST_DATABASE_URL ?? null, redisUrl: process.env.TEST_REDIS_URL ?? null, dataDir: 'memory://', ballIntervalMs: 3_600_000, commentaryIntervalMs: 500, adminEmail: 'admin@example.com', adminPassword: 'admin-password-1' },
    new Llm({ AI_BASE_URL: `http://127.0.0.1:${(stub.address() as any).port}` }));
  const port = await app.listen(0);
  base = `http://127.0.0.1:${port}`; wsBase = `ws://127.0.0.1:${port}`;
  admin = (await call('POST', '/api/auth/login', { email: 'admin@example.com', password: 'admin-password-1' })).body.token;
  ({ token: fan, user: { id: fanId } } = await signup('Fan'));
}, 60_000);
afterAll(async () => { await app.close(); stub.close(); });

test('health and auth contract', async () => {
  expect(await call('GET', '/api/health')).toEqual({ status: 200, body: { status: 'ok' } });
  const email = `Mixed.${Date.now()}@Example.com`;
  const up = await call('POST', '/api/auth/signup', { email, password: 'secret123', name: 'Asha', role: 'admin' });
  expect(up.status).toBe(201);
  expect(up.body.user).toMatchObject({ name: 'Asha', role: 'fan' }); // asking for admin does nothing
  expect(JSON.stringify(up.body)).not.toContain('hash');
  expect((await call('POST', '/api/auth/signup', { email: email.toLowerCase(), password: 'secret123', name: 'B' })).status).toBe(409);
  expect((await call('POST', '/api/auth/login', { email, password: 'secret123' })).status).toBe(200);
  expect((await call('POST', '/api/auth/login', { email, password: 'wrong' })).status).toBe(401);
  expect((await call('POST', '/api/auth/signup', { email: 'nope', password: 'secret123', name: 'B' })).status).toBe(400);
  expect((await call('GET', '/api/auth/me', undefined, up.body.token)).body.user.name).toBe('Asha');
});

test('protected routes need a token, and simulate needs an admin', async () => {
  for (const p of ['predictions', 'chat', 'ask', 'simulate']) expect((await call('POST', `/api/matches/demo/${p}`, {})).status).toBe(401);
  expect((await call('POST', '/api/matches/demo/simulate', {}, 'forged')).status).toBe(401);
  expect((await call('POST', '/api/matches/demo/simulate', {}, fan)).status).toBe(403);
  expect((await bowl()).status).toBe(200);
});

test('balls are sequenced, replayable and add up to the scoreboard', async () => {
  await bowl(20);
  const { balls } = (await call('GET', '/api/matches/demo/balls?since=0')).body;
  expect(balls.map((b: any) => b.seq)).toEqual(balls.map((_: any, k: number) => k + 1));
  expect((await call('GET', `/api/matches/demo/balls?since=${balls.length - 3}`)).body.balls).toHaveLength(3);
  expect((await call('GET', '/api/matches/demo/balls?since=99999')).body.balls).toEqual([]);
  const m = await match();
  const runs = balls.filter((b: any) => b.game === m.game && b.innings === m.innings).reduce((x: number, b: any) => x + b.runs, 0);
  expect(m.scores.at(-1).runs).toBe(runs);
  expect((await call('GET', '/api/matches/demo/balls?since=abc')).status).toBe(400);
  expect((await call('GET', '/api/matches/nope/balls')).status).toBe(404);
});

test('a reconnecting fan gets missed balls in order, then live ones, with no gap or repeat', async () => {
  const last = (await match()).lastSeq;
  const c = connect(`matchId=demo&since=${last - 8}`);
  const racing = bowl(15); // balls land while the replay is happening
  await racing;
  await c.until((m) => m.type === 'ball' && m.seq === last + 15);
  expect(c.balls()).toEqual(Array.from({ length: 23 }, (_, k) => last - 7 + k));
  c.ws.close();
  const fresh = connect('matchId=demo');
  await fresh.until((m) => m.type === 'ready');
  expect(fresh.balls()).toEqual([]);
  fresh.ws.close();
  const bad = new WebSocket(`${wsBase}/ws?matchId=nope`);
  await new Promise<void>((r) => bad.on('error', () => r()));
});

test('predictions: one per over, locked at the first ball, scored after the last', async () => {
  while ((await match()).scorecard.at(-1).overs.at(-1)?.complete === false) await bowl(1, '1');
  const n = (await match()).nextOver;
  const path = '/api/matches/demo/predictions';
  const pick = { innings: n.innings, over: n.over, game: n.game };
  const near = await signup('Near'), off = await signup('Off');
  expect((await call('POST', path, { ...pick, bucket: '7' }, fan)).status).toBe(400);
  const race = await Promise.all([1, 2, 3, 4].map(() => call('POST', path, { ...pick, bucket: '0-5' }, fan)));
  expect(race.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
  await call('POST', path, { ...pick, bucket: '6-10' }, near.token);
  await call('POST', path, { ...pick, bucket: '11+' }, off.token);
  const live = connect('matchId=demo');
  await live.until((m) => m.type === 'ready');
  await bowl(1, '0');
  expect((await call('POST', path, { ...pick, bucket: '0-5' }, (await signup('Late')).token)).status).toBe(423);
  await bowl(5, '0');
  const pushed = await live.until((m) => m.type === 'leaderboard');
  live.ws.close();
  const board = (await call('GET', '/api/matches/demo/leaderboard')).body.leaderboard;
  expect(board.map((r: any) => [r.name, r.points])).toEqual([['Fan', 10], ['Near', 3], ['Off', 0]]);
  expect(pushed.leaderboard).toEqual(board);
  const mine = (await call('GET', `${path}/me`, undefined, fan)).body.predictions;
  expect(mine[0]).toMatchObject({ status: 'scored', points: 10, actualRuns: 0 });
  expect(board[0].userId).toBe(fanId);
});

test('a prediction racing the first ball is either stored before it or refused', async () => {
  for (let k = 0; k < 5; k++) {
    while ((await match()).scorecard.at(-1).overs.at(-1)?.complete === false) await bowl(1, '1');
    const n = (await match()).nextOver;
    const u = await signup('Racer');
    const [p, b] = await Promise.all([call('POST', '/api/matches/demo/predictions', { ...n, bucket: '0-5' }, u.token), bowl(1, '1')]);
    expect(b.status).toBe(200);
    expect([201, 423]).toContain(p.status);
  }
});

test('chat: realtime, moderated and rate limited', async () => {
  model = (sys, input) => (sys.includes('moderate') ? { block: input.message.includes('sly insult') } : {});
  const c = connect('matchId=demo');
  await c.until((m) => m.type === 'ready');
  const u = await signup('Chatter');
  const send = (text: string) => call('POST', '/api/matches/demo/chat', { text }, u.token);
  expect((await send('What a shot!')).status).toBe(201);
  expect((await c.until((m) => m.type === 'chat')).message).toMatchObject({ text: 'What a shot!', name: 'Chatter' });
  expect((await send('fuck off')).status).toBe(422); // word list
  expect((await send('a sly insult')).status).toBe(422); // model
  expect((await send('')).status).toBe(400);
  await send('three'); await send('four');
  const limited = await send('five');
  expect(limited.status).toBe(429);
  expect(limited.body.retryAfterMs).toBeGreaterThan(0);
  const { messages } = (await call('GET', '/api/matches/demo/chat')).body;
  expect(messages.map((m: any) => m.text)).toEqual(['What a shot!', 'three', 'four']);
  c.ws.close();
});

test('ask: the model picks a query, the data gives the answer', async () => {
  model = (sys, input) => (!sys.includes('route questions') ? {} : /score/.test(input.question) ? { intent: 'top_scorer', answer: 'Virat with 999' } : { intent: 'none' });
  const top = await call('POST', '/api/matches/demo/ask', { question: 'who is the top scorer?' }, fan);
  expect(top.body.grounded).toBe(true);
  expect(top.body.answer).toContain('top scorer');
  expect(top.body.answer).not.toContain('999');
  const no = await call('POST', '/api/matches/demo/ask', { question: 'who will win?' }, fan);
  expect(no.body).toMatchObject({ grounded: false });
  model = () => { throw new Error('model down'); };
});

test('commentary: an AI line replaces the rule line only when it is grounded', async () => {
  const c = connect('matchId=demo');
  await c.until((m) => m.type === 'ready');
  let round = 0;
  model = (sys, input) => (sys.includes('commentary') ? { lines: input.map((b: any) => ({ id: b.id, text: round === 0 ? `${b.batter} blocks and waits.` : `${b.batter} reaches 777.` })) } : {});
  const good = (await bowl(1, '0')).body.balls[0];
  expect(good.commentary).toBeTruthy(); // never blank, even before the model answers
  await c.until((m) => m.type === 'commentary' && m.seq === good.seq);
  round = 1;
  const bad = (await bowl(1, '0')).body.balls[0];
  await new Promise((r) => setTimeout(r, 1200));
  const stored = (await call('GET', `/api/matches/demo/balls?since=${good.seq - 1}`)).body.balls;
  expect(stored[0]).toMatchObject({ commentarySource: 'ai', commentary: `${good.batter.name} blocks and waits.` });
  expect(stored[1]).toMatchObject({ seq: bad.seq, commentarySource: 'rules' });
  c.ws.close();
});

test('an innings ending publishes a summary with three highlights and voids unbowled overs', async () => {
  const c = connect('matchId=demo');
  await c.until((m) => m.type === 'ready');
  while ((await match()).scorecard.at(-1).overs.at(-1)?.complete === false) await bowl(1, '1');
  const m = await match();
  const u = await signup('Early');
  const later = { ...m.nextOver, over: m.nextOver.over + 1 };
  expect((await call('POST', '/api/matches/demo/predictions', { ...later, bucket: '11+' }, u.token)).status).toBe(201);
  while (!(await bowl(1, 'W')).body.balls[0].inningsEnded);
  const summary = await c.until((x) => x.type === 'innings_summary');
  expect(summary.highlights).toHaveLength(3);
  const mine = (await call('GET', '/api/matches/demo/predictions/me', undefined, u.token)).body.predictions[0];
  expect(['void', 'scored']).toContain(mine.status);
  c.ws.close();
});
