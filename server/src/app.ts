import { existsSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';
import compression from 'compression';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { ask } from './ask.ts';
import { HttpError, hashPassword, loadSecret, requireAdmin, requireUser, seedAdmin, signToken, verifyPassword, type User } from './auth.ts';
import { openBus } from './bus.ts';
import { Commentator } from './commentary.ts';
import type { Config } from './config.ts';
import { BUCKETS, currentInnings, scoreLine, type GameState } from './cricket.ts';
import { openDb } from './db.ts';
import { Engine } from './engine.ts';
import { Hub } from './hub.ts';
import { Llm } from './llm.ts';
import { moderate } from './moderation.ts';
import { leaderboard, nextOver, windowFor } from './predictions.ts';
import { nextDelivery, outcome } from './simulator.ts';
import { FIXTURES } from './teams.ts';

interface MatchRow { id: string; title: string; venue: string; state: GameState; last_seq: number }

const Email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.'));
const Signup = z.object({
  email: Email,
  password: z.string().min(6, 'Use at least 6 characters for the password.').max(200, 'That password is too long.'),
  name: z.string().trim().min(1, 'Enter your name.').max(40, 'Use at most 40 characters for the name.'),
});
const Login = z.object({ email: Email, password: z.string().min(1, 'Enter your password.').max(200) });
const Predict = z.object({
  innings: z.number().int().min(1).max(2), over: z.number().int(), bucket: z.enum(BUCKETS, 'Pick 0-5, 6-10 or 11+.'),
  game: z.number().int().positive().optional(),
});
const Chat = z.object({ text: z.string().trim().min(1, 'Write a message first.').max(280, 'Keep it under 280 characters.') });
const Question = z.object({ question: z.string().trim().min(2, 'Ask a question first.').max(300, 'Keep the question under 300 characters.') });
const Simulate = z.object({
  balls: z.number().int().min(1).max(30).default(1),
  outcome: z.enum(['0', '1', '2', '3', '4', '6', 'W', 'wide', 'noball', 'bye', 'legbye']).optional(),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body ?? {});
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  const generic = /^Invalid input/.test(issue.message);
  throw new HttpError(400, 'invalid', generic ? `Check the "${issue.path.join('.') || 'body'}" field.` : issue.message, { field: issue.path.join('.') });
}

export async function createApp(config: Config, llm = new Llm()) {
  const db = await openDb(config.databaseUrl, config.dataDir);
  const secret = await loadSecret(db, config.jwtSecret);
  await seedAdmin(db, config.adminEmail, config.adminPassword);
  const bus = openBus(config.redisUrl);

  const row = async (id: string): Promise<MatchRow> => {
    const [m] = await db.query<MatchRow>('SELECT * FROM matches WHERE id = $1', [id]);
    if (!m) throw new HttpError(404, 'not_found', 'That match doesn\'t exist.');
    return m;
  };
  const brief = (m: MatchRow) => {
    const s = m.state;
    const i = currentInnings(s);
    return {
      id: m.id, title: m.title, venue: m.venue, status: 'live', simulated: true, game: s.game, lastSeq: m.last_seq,
      teams: s.teams.map((t) => ({ id: t.id, name: t.name, short: t.short })), innings: i.innings, battingTeam: i.battingTeam,
      scores: s.innings.map((x) => ({ team: x.battingTeam, ...scoreLine(x) })), result: s.result, fans: hub.fans(m.id),
    };
  };
  const summaries = (id: string, game: number) => db.query('SELECT summary FROM innings_summaries WHERE match_id = $1 AND game = $2 ORDER BY innings', [id, game]).then((r) => r.map((x: any) => x.summary));
  const full = async (id: string) => {
    const m = await row(id);
    return { ...brief(m), scorecard: m.state.innings, squads: m.state.teams, nextOver: nextOver(m.state), summaries: await summaries(id, m.state.game) };
  };

  const hub = new Hub(db, bus, config.retainGames, FIXTURES.map((f) => f.id), full);
  const commentator = new Commentator(llm, config.commentaryIntervalMs, (id) => hub.fans(id) > 0, async (e, text) => {
    await db.query(`UPDATE balls SET event = event || $3::jsonb WHERE match_id = $1 AND seq = $2`,
      [e.matchId, e.seq, JSON.stringify({ commentary: text, commentarySource: 'ai' })]);
    bus.publish({ matchId: e.matchId, kind: 'commentary', payload: { type: 'commentary', matchId: e.matchId, seq: e.seq, text, source: 'ai' } });
  });
  const engine = new Engine(db, bus, llm, commentator, config.ballIntervalMs, config.retainGames);
  await engine.seed();
  await hub.load();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(compression());
  app.use((req, res, next) => {
    res.set({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'X-Content-Type-Options': 'nosniff' });
    if (req.method === 'OPTIONS') return void res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  const user = requireUser(db, secret);
  const limit = async (key: string, max: number, windowMs: number, message: string) => {
    const wait = await bus.take(key, max, windowMs);
    if (wait) throw new HttpError(429, 'rate_limited', message, { retryAfterMs: wait });
  };
  const session = (u: User) => ({ token: signToken(u, secret), user: { id: u.id, email: u.email, name: u.name, role: u.role } });

  app.get('/api/health', (_req, res) => void res.json({ status: 'ok' }));

  app.post('/api/auth/signup', async (req, res) => {
    const b = parse(Signup, req.body);
    // Roles are never read from the request: everyone who signs up is a fan.
    const [u] = await db.query<User>(
      'INSERT INTO users (email, name, password_hash) VALUES ($1,$2,$3) ON CONFLICT (email) DO NOTHING RETURNING id, email, name, role',
      [b.email, b.name, await hashPassword(b.password)]);
    if (!u) throw new HttpError(409, 'email_taken', 'That email already has an account. Log in instead.');
    res.status(201).json(session(u));
  });
  app.post('/api/auth/login', async (req, res) => {
    const b = parse(Login, req.body);
    // Counted before the password is checked, so guessing stops even when a later guess is right.
    await limit(`login:${req.ip}:${b.email}`, 20, 15 * 60_000, 'Too many login attempts. Try again in a few minutes.');
    const [u] = await db.query<User & { password_hash: string }>('SELECT * FROM users WHERE email = $1', [b.email]);
    const known = u?.password_hash ?? DUMMY_HASH;
    const ok = await verifyPassword(b.password, known);
    if (!u || !ok) throw new HttpError(401, 'bad_login', 'That email and password don\'t match.');
    res.json(session(u));
  });
  app.get('/api/auth/me', user, (_req, res) => void res.json({ user: res.locals.user }));

  app.get('/api/matches', async (_req, res) => {
    const rows = await db.query<MatchRow>('SELECT * FROM matches ORDER BY (id = \'demo\') DESC, id');
    const recent = await db.query(`SELECT g.match_id AS "matchId", m.title, g.game, g.result, g.winner, g.scores, g.finished_at AS "finishedAt"
      FROM games g JOIN matches m ON m.id = g.match_id ORDER BY g.finished_at DESC LIMIT 8`);
    res.json({ matches: rows.map(brief), recent });
  });
  app.get('/api/matches/:id', async (req, res) => void res.json({ match: await full(req.params.id) }));
  app.get('/api/matches/:id/balls', async (req, res) => {
    await row(req.params.id);
    const since = req.query.since === undefined || req.query.since === '' ? 0 : Number(req.query.since);
    if (!Number.isInteger(since) || since < 0) throw new HttpError(400, 'invalid', '"since" must be a whole number, 0 or more.');
    const f = hub.ballsSince(req.params.id, since);
    res.type('json').send(`{"balls":[${f.json.join(',')}],"lastSeq":${f.last},"firstSeq":${f.first},"truncated":${since + 1 < f.first}}`);
  });

  app.post('/api/matches/:id/predictions', user, async (req, res) => {
    const b = parse(Predict, req.body);
    const id = String(req.params.id);
    const prediction = await db.tx(async (q) => {
      // Waits for any ball in progress. The ball loop takes the same row, so a prediction
      // is either stored before the over's first ball or refused.
      const [m] = await q.query<{ state: GameState }>('SELECT state FROM matches WHERE id = $1 FOR UPDATE', [id]);
      if (!m) throw new HttpError(404, 'not_found', 'That match doesn\'t exist.');
      const game = b.game ?? m.state.game;
      const open = windowFor(m.state, { game, innings: b.innings as 1 | 2, over: b.over });
      if (open === 'invalid') throw new HttpError(400, 'invalid', 'Overs run from 1 to 20.', { field: 'over' });
      if (open === 'locked') throw new HttpError(423, 'locked', `Over ${b.over} has started, so predictions for it are closed.`);
      if (open === 'too-early') throw new HttpError(409, 'too_early', `Over ${b.over} isn't open for predictions yet.`, { nextOver: nextOver(m.state) });
      const [p] = await q.query(
        `INSERT INTO predictions (match_id, game, innings, over_no, user_id, bucket) VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT DO NOTHING RETURNING id::int, game, innings, over_no AS over, bucket, status, points`,
        [id, game, b.innings, b.over, res.locals.user.id, b.bucket]);
      if (!p) throw new HttpError(409, 'duplicate', `You've already predicted over ${b.over}.`);
      return p;
    });
    res.status(201).json({ prediction });
  });
  app.get('/api/matches/:id/predictions/me', user, async (req, res) => {
    const predictions = await db.query(
      `SELECT id::int, game, innings, over_no AS over, bucket, status, points, actual_runs AS "actualRuns"
       FROM predictions WHERE match_id = $1 AND user_id = $2 ORDER BY id DESC LIMIT 60`, [req.params.id, res.locals.user.id]);
    res.json({ predictions });
  });
  app.get('/api/matches/:id/leaderboard', async (req, res) => {
    const m = await row(req.params.id);
    const scope = req.query.scope === 'game' ? 'game' : 'all';
    res.json({ scope, game: m.state.game, leaderboard: await leaderboard(db, m.id, scope === 'game' ? m.state.game : null) });
  });

  const chatColumns = 'id::int, user_id AS "userId", name, text, created_at AS "createdAt"';
  app.get('/api/matches/:id/chat', async (req, res) => {
    await row(req.params.id);
    const messages = await db.query(`SELECT ${chatColumns} FROM chat_messages WHERE match_id = $1 ORDER BY chat_messages.id DESC LIMIT 60`, [req.params.id]);
    res.json({ messages: messages.reverse() });
  });
  app.post('/api/matches/:id/chat', user, async (req, res) => {
    const id = String(req.params.id);
    const { text } = parse(Chat, req.body);
    await row(id);
    const u: User = res.locals.user;
    await limit(`chat:${u.id}`, 5, 10_000, 'You can send 5 messages every 10 seconds.');
    if (!(await moderate(llm, text)).ok) throw new HttpError(422, 'blocked', 'That message wasn\'t sent. Keep it about the cricket, without insults or abuse.');
    const [message] = await db.query(`INSERT INTO chat_messages (match_id, user_id, name, text) VALUES ($1,$2,$3,$4) RETURNING ${chatColumns}`, [id, u.id, u.name, text]);
    bus.publish({ matchId: id, kind: 'chat', payload: { type: 'chat', matchId: id, message } });
    res.status(201).json({ message });
  });

  app.post('/api/matches/:id/ask', user, async (req, res) => {
    const { question } = parse(Question, req.body);
    const m = await row(String(req.params.id));
    await limit(`ask:${res.locals.user.id}`, 20, 60_000, 'That\'s a lot of questions. Try again in a minute.');
    res.json(await ask(llm, question, m.state, m.venue, hub.lastBall(m.id)));
  });

  app.post('/api/matches/:id/simulate', user, requireAdmin, async (req, res) => {
    const b = parse(Simulate, req.body);
    const id = String(req.params.id);
    await row(id);
    const balls = [];
    for (let k = 0; k < b.balls; k++) balls.push(await engine.bowl(id, (s) => (b.outcome ? outcome(b.outcome, s) : nextDelivery(s))));
    res.json({ balls });
  });

  app.use('/api', () => { throw new HttpError(404, 'not_found', 'No such endpoint.'); });

  const web = resolve(import.meta.dirname, '../public');
  if (existsSync(web)) {
    app.use(express.static(web, { setHeaders: (res, path) => { res.set('Cache-Control', /_expo|assets/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'); } }));
    app.get('/{*path}', (_req, res) => void res.sendFile(resolve(web, 'index.html'), { headers: { 'Cache-Control': 'no-cache' } }));
  } else {
    app.get('/', (_req, res) => void res.json({ name: 'Krikbuzz Live server', status: 'ok', matches: '/api/matches' }));
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      if (err.status === 429) res.set('Retry-After', String(Math.ceil((err.extra.retryAfterMs as number) / 1000)));
      return void res.status(err.status).json({ error: err.message, code: err.code, ...err.extra });
    }
    if (err?.type === 'entity.parse.failed') return void res.status(400).json({ error: 'The request body isn\'t valid JSON.', code: 'invalid' });
    if (err?.status >= 400 && err?.status < 500) return void res.status(err.status).json({ error: 'That request can\'t be read.', code: 'invalid' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side. Try again.', code: 'server_error' });
  });

  const server: Server = createServer(app);
  hub.attach(server);

  return {
    server, engine, db, hub, llm,
    async listen(port: number) {
      await new Promise<void>((ok, fail) => { server.once('error', fail); server.listen(port, () => ok()); });
      void engine.start();
      return (server.address() as { port: number }).port;
    },
    async close() {
      engine.stop();
      commentator.stop();
      hub.close();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
      await bus.close();
      await new Promise((r) => setTimeout(r, 100)); // lets a ball in flight commit
      await db.close();
    },
  };
}

/** Checked when the email is unknown, so a wrong email takes as long as a wrong password. */
const DUMMY_HASH = await hashPassword('not a real password');
