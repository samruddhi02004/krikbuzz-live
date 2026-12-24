import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { api, getServer, socketUrl } from './api';
import { applyBall } from './score';
import type { Ball, BoardRow, ChatMessage, Match, Summary } from './types';

export type Status = 'connecting' | 'live' | 'offline';
export interface MatchState {
  status: Status;
  match: Match | null;
  balls: Ball[];
  lastSeq: number;
  chat: ChatMessage[] | null;
  board: BoardRow[] | null;
  fans: number;
  /** When the cached score was saved, shown while offline. */
  savedAt: number | null;
  missing: boolean;
}
export type LiveEvent = { type: 'ball'; ball: Ball } | { type: 'reactions'; counts: Record<string, number> } | { type: 'settled' };

const KEEP = 300;
const SILENCE_MS = 10_000;
const empty: MatchState = { status: 'connecting', match: null, balls: [], lastSeq: 0, chat: null, board: null, fans: 0, savedAt: null, missing: false };

/** Owns the socket for one match: replay, reconnection, offline copy and everything derived from messages. */
export class MatchConnection {
  state: MatchState = empty;
  private listeners = new Set<() => void>();
  private events = new Set<(e: LiveEvent) => void>();
  private ws: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private replay: Ball[] | null = null;
  private attempt = 0;
  private heard = 0;
  private savedSeq = 0;
  private running = false;
  private cold = true;
  private cleanup: (() => void)[] = [];

  constructor(readonly id: string) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getState = () => this.state;
  onEvent(fn: (e: LiveEvent) => void) { this.events.add(fn); return () => { this.events.delete(fn); }; }
  private emit(e: LiveEvent) { this.events.forEach((fn) => fn(e)); }
  private set(patch: Partial<MatchState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach((fn) => fn()); }

  async start() {
    this.running = true;
    this.watchdog = setInterval(() => {
      if (this.ws && Date.now() - this.heard > SILENCE_MS) this.drop();
    }, 2000);
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') this.nudge(); else this.save();
    });
    this.cleanup.push(() => app.remove());
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      const online = () => this.nudge();
      const offline = () => this.drop();
      window.addEventListener('online', online);
      window.addEventListener('offline', offline);
      this.cleanup.push(() => { window.removeEventListener('online', online); window.removeEventListener('offline', offline); });
    }
    await this.restore();
    if (this.running) this.connect();
  }

  stop() {
    this.running = false;
    this.save();
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    if (this.retry) clearTimeout(this.retry);
    if (this.watchdog) clearInterval(this.watchdog);
    this.detach();
  }

  /** Reconnects now instead of waiting out the back-off. */
  nudge = () => {
    if (!this.running || (this.ws && Date.now() - this.heard < SILENCE_MS)) return;
    this.attempt = 0;
    this.detach();
    this.connect();
  };

  react(emoji: string) {
    if (this.state.status === 'live' && this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'react', emoji }));
  }

  private detach() {
    const ws = this.ws;
    this.ws = null;
    this.replay = null;
    if (!ws) return;
    ws.onopen = ws.onmessage = ws.onclose = null;
    ws.onerror = () => {};
    ws.close();
  }

  private connect() {
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (this.state.status !== 'offline') this.set({ status: 'connecting' });
    const { lastSeq } = this.state;
    // The first connection after opening the app is happy with recent balls. Later ones need every missed ball.
    const query = `matchId=${encodeURIComponent(this.id)}${lastSeq ? `&since=${lastSeq}` : ''}${this.cold ? `&recent=${KEEP}` : ''}`;
    const ws = new WebSocket(socketUrl(`/ws?${query}`));
    this.ws = ws;
    this.heard = Date.now();
    ws.onmessage = (e) => { if (this.ws === ws) this.receive(String(e.data)); };
    ws.onclose = () => { if (this.ws === ws) this.drop(); };
    ws.onerror = () => {};
  }

  private drop() {
    this.detach();
    if (!this.running) return;
    this.set({ status: 'offline' });
    // A spread-out retry stops every phone in a stadium from reconnecting in the same instant.
    const wait = Math.min(10_000, 500 * 2 ** this.attempt++) * (0.7 + Math.random() * 0.6);
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => this.connect(), wait);
    if (!this.state.match) void this.checkExists();
  }

  private async checkExists() {
    try { await api(`/matches/${encodeURIComponent(this.id)}`); } catch (e: any) { if (e.status === 404) { this.set({ missing: true }); this.stop(); } }
  }

  receive(raw: string) {
    this.heard = Date.now();
    const m = JSON.parse(raw);
    switch (m.type) {
      case 'snapshot': {
        // Anything but a clean continuation (first visit, long absence, reset server) starts the feed again.
        if (m.from !== this.state.lastSeq) this.state = { ...this.state, balls: [], lastSeq: m.from };
        this.replay = [];
        this.set({ match: m.match, savedAt: null });
        break;
      }
      case 'ball':
        if (this.replay) this.replay.push(m); else this.add([m], true);
        break;
      case 'ready': {
        const missed = this.replay ?? [];
        this.replay = null;
        this.attempt = 0;
        this.cold = false;
        this.add(missed, false);
        this.set({ status: 'live' });
        this.emit({ type: 'settled' });
        void this.loadSocial();
        break;
      }
      case 'commentary': {
        const at = this.state.balls.findIndex((b) => b.seq === m.seq);
        if (at >= 0) {
          const balls = this.state.balls.slice();
          balls[at] = { ...balls[at], commentary: m.text, commentarySource: m.source };
          this.set({ balls });
        }
        break;
      }
      case 'innings_summary': {
        const { match } = this.state;
        const s: Summary = { game: m.game, innings: m.innings, team: m.team, headline: m.headline, highlights: m.highlights, source: m.source };
        if (match && match.game === s.game) this.set({ match: { ...match, summaries: [...match.summaries.filter((x) => x.innings !== s.innings), s] } });
        break;
      }
      case 'chat': this.addChat(m.message); break;
      case 'leaderboard': this.set({ board: m.leaderboard }); this.emit({ type: 'settled' }); break;
      case 'presence': if (m.fans !== this.state.fans) this.set({ fans: m.fans }); break;
      case 'reactions': this.emit({ type: 'reactions', counts: m.counts }); break;
    }
  }

  private add(incoming: Ball[], live: boolean) {
    const fresh = incoming.filter((b) => b.seq > this.state.lastSeq);
    if (!fresh.length) return;
    let { match } = this.state;
    for (const b of fresh) if (match) match = applyBall(match, b);
    const all = [...this.state.balls, ...fresh];
    this.set({ match, balls: all.length > KEEP + 60 ? all.slice(-KEEP) : all, lastSeq: fresh[fresh.length - 1].seq });
    if (live) fresh.forEach((ball) => this.emit({ type: 'ball', ball }));
    if (this.state.lastSeq - this.savedSeq >= 6) this.save();
  }

  addChat(message: ChatMessage) {
    const chat = this.state.chat ?? [];
    if (!chat.some((c) => c.id === message.id)) this.set({ chat: [...chat, message].sort((a, b) => a.id - b.id).slice(-200) });
  }

  /** Chat and the leaderboard aren't replayed ball by ball, so they are refreshed after each connection. */
  async loadSocial() {
    await Promise.all([
      api<{ messages: ChatMessage[] }>(`/matches/${this.id}/chat`).then((r) => {
        const newer = (this.state.chat ?? []).filter((c) => !r.messages.some((m) => m.id === c.id) && c.id > (r.messages[r.messages.length - 1]?.id ?? 0));
        this.set({ chat: [...r.messages, ...newer] });
      }).catch(() => {}),
      api<{ leaderboard: BoardRow[] }>(`/matches/${this.id}/leaderboard`).then((r) => this.set({ board: r.leaderboard })).catch(() => {}),
    ]);
  }

  private get cacheKey() { return `krikbuzz.match.${this.id}`; }
  private save() {
    const { match, balls, lastSeq } = this.state;
    if (!match || lastSeq === this.savedSeq) return;
    this.savedSeq = lastSeq;
    AsyncStorage.setItem(this.cacheKey, JSON.stringify({ server: getServer(), at: Date.now(), match, balls: balls.slice(-120), lastSeq })).catch(() => {});
  }
  private async restore() {
    try {
      const c = JSON.parse((await AsyncStorage.getItem(this.cacheKey)) ?? 'null');
      if (c?.server === getServer() && c.match && this.running) {
        this.savedSeq = c.lastSeq;
        this.set({ match: c.match, balls: c.balls, lastSeq: c.lastSeq, savedAt: c.at });
      }
    } catch { /* A damaged copy is ignored: the server sends a full one. */ }
  }
}
