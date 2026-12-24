import type { Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { Bus } from './bus.ts';
import type { BallEvent } from './cricket.ts';
import type { Db } from './db.ts';

interface Cached { seq: number; game: number; json: string }

/** The stored balls of one match, already serialised, so a replay costs no query and no JSON work. */
class Feed {
  balls: Cached[] = [];
  private healing: Promise<void> | null = null;
  constructor(private db: Db, private matchId: string, private retainGames: number) {}

  get lastSeq() { return this.balls.length ? this.balls[this.balls.length - 1].seq : 0; }

  /** Loads whatever is missing. Concurrent callers share one query. */
  heal(): Promise<void> {
    return this.healing ??= (async () => {
      try {
        const rows = await this.db.query<{ event: BallEvent }>('SELECT event FROM balls WHERE match_id = $1 AND seq > $2 ORDER BY seq', [this.matchId, this.lastSeq]);
        rows.forEach((r) => this.append(r.event));
      } finally {
        this.healing = null;
      }
    })();
  }

  /** Returns false when an earlier ball is missing, which can happen if Redis drops a message. */
  append(e: BallEvent): boolean {
    if (e.seq <= this.lastSeq) return true;
    if (this.balls.length && e.seq !== this.lastSeq + 1) return false;
    if (!this.balls.length && e.seq !== 1 && !this.healing) return false;
    this.balls.push({ seq: e.seq, game: e.game, json: JSON.stringify(e) });
    if (this.balls[0].game <= e.game - this.retainGames - 1) this.balls = this.balls.filter((b) => b.game > e.game - this.retainGames - 1);
    return true;
  }

  since(seq: number): Cached[] {
    if (!this.balls.length) return [];
    return this.balls.slice(Math.max(0, seq + 1 - this.balls[0].seq));
  }

  setCommentary(seq: number, text: string, source: 'ai') {
    const b = this.balls.length ? this.balls[seq - this.balls[0].seq] : undefined;
    if (b) b.json = JSON.stringify({ ...JSON.parse(b.json), commentary: text, commentarySource: source });
  }
}

interface Client { ws: WebSocket; matchId: string; last: number; live: boolean; alive: boolean; reacts: number }

export const REACTIONS = ['🔥', '👏', '😱', '💔', '🏏'];
const MAX_BUFFER = 4 * 1024 * 1024;

export class Hub {
  readonly wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  private feeds = new Map<string, Feed>();
  private clients = new Map<string, Set<Client>>();
  private elsewhere = new Map<string, { counts: Record<string, number>; at: number }>();
  private reactions = new Map<string, Record<string, number>>();
  private timers: NodeJS.Timeout[];
  private snapshots = new Map<string, { seq: number; value: Promise<unknown> }>();

  constructor(
    private db: Db, private bus: Bus, retainGames: number, matchIds: string[],
    private snapshot: (matchId: string) => Promise<unknown>,
  ) {
    for (const id of matchIds) { this.feeds.set(id, new Feed(db, id, retainGames)); this.clients.set(id, new Set()); }
    bus.subscribe((m, from) => this.receive(m.matchId, m.kind, m.payload, from));
    this.timers = [
      setInterval(() => this.heartbeat(), 20_000),
      setInterval(() => this.presence(), 4000),
      setInterval(() => this.flushReactions(), 600),
      setInterval(() => void this.audit(), 5000),
    ];
  }

  async load() { await Promise.all([...this.feeds.values()].map((f) => f.heal())); }

  attach(server: Server) {
    server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://local');
      const matchId = url.searchParams.get('matchId') ?? 'demo';
      const raw = url.searchParams.get('since');
      const since = raw === null || raw === '' ? null : Number(raw);
      const refuse = (line: string) => socket.end(`HTTP/1.1 ${line}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      if (url.pathname !== '/ws') return refuse('404 Not Found');
      if (!this.feeds.has(matchId)) return refuse('404 Not Found');
      if (since !== null && (!Number.isInteger(since) || since < 0)) return refuse('400 Bad Request');
      // An app opening a match for the first time asks for the last few balls, not the whole archive.
      const recent = Math.floor(Number(url.searchParams.get('recent'))) || 0;
      this.wss.handleUpgrade(req, socket, head, (ws) => void this.join(ws, matchId, since, recent));
    });
  }

  /** One database read per ball, however many fans arrive at once. */
  private freshSnapshot(matchId: string): Promise<unknown> {
    const seq = this.feeds.get(matchId)!.lastSeq;
    const saved = this.snapshots.get(matchId);
    if (saved?.seq === seq) return saved.value;
    const value = this.snapshot(matchId);
    this.snapshots.set(matchId, { seq, value });
    value.catch(() => this.snapshots.delete(matchId));
    return value;
  }

  private async join(ws: WebSocket, matchId: string, since: number | null, recent: number) {
    const feed = this.feeds.get(matchId)!;
    const c: Client = { ws, matchId, last: 0, live: false, alive: true, reacts: 0 };
    ws.on('pong', () => { c.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { this.clients.get(matchId)!.delete(c); });
    ws.on('message', (data) => this.incoming(c, String(data)));
    this.clients.get(matchId)!.add(c);
    try {
      const snap = await this.freshSnapshot(matchId);
      // A sequence from the future means the server was reset, so the client starts from now.
      const first = feed.balls[0]?.seq ?? 1;
      c.last = Math.max(first - 1, since === null ? feed.lastSeq : Math.min(since, feed.lastSeq));
      if (recent > 0) c.last = Math.max(since ?? 0, first - 1, feed.lastSeq - recent);
      if (c.last > feed.lastSeq) c.last = feed.lastSeq;
      ws.send(JSON.stringify({ type: 'snapshot', matchId, lastSeq: feed.lastSeq, from: c.last, truncated: since !== null && since + 1 < first, match: snap }));
      this.presence(c);
      this.catchUp(c);
    } catch (e) {
      console.error('Join:', (e as Error).message);
      ws.close(1011, 'Try again');
    }
  }

  /**
   * Sends every ball after the client's last one, then marks it live. This runs in one
   * synchronous step, so no new ball can slip in between the replay and the live feed.
   */
  private catchUp(c: Client) {
    for (const b of this.feeds.get(c.matchId)!.since(c.last)) { c.ws.send(b.json); c.last = b.seq; }
    if (!c.live) { c.live = true; c.ws.send(JSON.stringify({ type: 'ready', lastSeq: c.last })); }
  }

  private receive(matchId: string, kind: string, payload: any, from: string) {
    const feed = this.feeds.get(matchId);
    if (!feed) return;
    if (kind === 'ball') {
      if (feed.append(payload)) this.fanOut(matchId);
      else void feed.heal().then(() => this.fanOut(matchId)).catch((e) => console.error('Feed:', e.message));
      return;
    }
    if (kind === 'commentary') feed.setCommentary(payload.seq, payload.text, payload.source);
    if (kind === 'presence') { if (from !== this.bus.instance) this.elsewhere.set(from, { counts: payload, at: Date.now() }); return; }
    if (kind === 'reactions') { if (from !== this.bus.instance) this.broadcast(matchId, payload); return; }
    if (kind === 'summary') this.snapshots.delete(matchId);
    this.broadcast(matchId, payload);
  }

  private fanOut(matchId: string) {
    for (const c of this.clients.get(matchId)!) {
      if (!c.live) continue;
      // A phone that stopped reading is cut loose. It reconnects with its last seq and misses nothing.
      if (c.ws.bufferedAmount > MAX_BUFFER) { c.ws.terminate(); continue; }
      this.catchUp(c);
    }
  }

  broadcast(matchId: string, message: unknown) {
    const json = JSON.stringify(message);
    for (const c of this.clients.get(matchId)!) if (c.live && c.ws.readyState === c.ws.OPEN) c.ws.send(json);
  }

  private incoming(c: Client, raw: string) {
    let m: any;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.type === 'ping') return void c.ws.send('{"type":"pong"}');
    if (m?.type !== 'react' || !REACTIONS.includes(m.emoji) || c.reacts >= 4) return;
    c.reacts++;
    const tally = this.reactions.get(c.matchId) ?? {};
    tally[m.emoji] = (tally[m.emoji] ?? 0) + 1;
    this.reactions.set(c.matchId, tally);
  }

  private flushReactions() {
    for (const [matchId, counts] of this.reactions) {
      const payload = { type: 'reactions', matchId, counts };
      this.broadcast(matchId, payload);
      this.bus.publish({ matchId, kind: 'reactions', payload });
    }
    this.reactions.clear();
    for (const set of this.clients.values()) for (const c of set) c.reacts = 0;
  }

  fans(matchId: string): number {
    let total = this.clients.get(matchId)?.size ?? 0;
    for (const [id, e] of this.elsewhere) {
      if (Date.now() - e.at > 12_000) this.elsewhere.delete(id);
      else total += e.counts[matchId] ?? 0;
    }
    return total;
  }

  private presence(only?: Client) {
    if (only) return void only.ws.send(JSON.stringify({ type: 'presence', matchId: only.matchId, fans: this.fans(only.matchId) }));
    const counts = Object.fromEntries([...this.clients].map(([id, set]) => [id, set.size]));
    this.bus.publish({ matchId: 'demo', kind: 'presence', payload: counts });
    for (const id of this.clients.keys()) this.broadcast(id, { type: 'presence', matchId: id, fans: this.fans(id) });
  }

  /** Catches balls lost between instances even when no later ball arrives to reveal the gap. */
  private async audit() {
    try {
      const rows = await this.db.query<{ id: string; last_seq: number }>('SELECT id, last_seq FROM matches');
      for (const r of rows) {
        const feed = this.feeds.get(r.id);
        if (feed && r.last_seq > feed.lastSeq) { await feed.heal(); this.fanOut(r.id); }
      }
    } catch (e) { console.error('Audit:', (e as Error).message); }
  }

  private heartbeat() {
    for (const set of this.clients.values()) for (const c of set) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      c.ws.ping();
    }
  }

  ballsSince(matchId: string, since: number) {
    const feed = this.feeds.get(matchId)!;
    return { first: feed.balls[0]?.seq ?? 1, last: feed.lastSeq, json: feed.since(since).map((b) => b.json) };
  }
  lastBall(matchId: string): BallEvent | null {
    const feed = this.feeds.get(matchId)!;
    return feed.balls.length ? JSON.parse(feed.balls[feed.balls.length - 1].json) : null;
  }

  close() {
    this.timers.forEach(clearInterval);
    for (const c of this.wss.clients) c.close(1001, 'Server restarting');
    this.wss.close();
  }
}
