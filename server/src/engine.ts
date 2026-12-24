import type { Bus } from './bus.ts';
import type { Commentator } from './commentary.ts';
import { ruleLine } from './commentary.ts';
import { advance, applyDelivery, currentInnings, newGame, scoreLine, teamOf, type BallEvent, type Delivery, type GameState } from './cricket.ts';
import type { Db } from './db.ts';
import type { Llm } from './llm.ts';
import { leaderboard, nextOver, settle } from './predictions.ts';
import { nextDelivery } from './simulator.ts';
import { polish, summarise } from './summary.ts';
import { FIXTURES } from './teams.ts';

export class Engine {
  private timers = new Set<NodeJS.Timeout>();
  private stopped = false;
  private epoch = 0;
  leading = false;

  constructor(
    private db: Db, private bus: Bus, private llm: Llm,
    private commentator: Commentator, private intervalMs: number, private retainGames: number,
  ) {}

  async seed() {
    for (const f of FIXTURES) {
      await this.db.query(
        'INSERT INTO matches (id, title, venue, state) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING',
        [f.id, f.title, f.venue, JSON.stringify(newGame(f.id, f.teams, 1, 0))]);
    }
  }

  /** Tries to become the one process that bowls. The others stand by and take over if it dies. */
  async start() {
    if (this.stopped) return;
    try {
      this.leading = await this.db.lead(() => {
        console.error('Lost the simulator lock, standing by');
        this.leading = false;
        this.epoch++;
        this.later(() => void this.start(), 1000);
      });
    } catch (e) {
      console.error('Simulator lock:', (e as Error).message);
    }
    if (!this.leading) return void this.later(() => void this.start(), 1500);
    const epoch = ++this.epoch;
    FIXTURES.forEach((f, k) => this.later(() => void this.loop(f.id, epoch), (k * this.intervalMs) / FIXTURES.length));
  }

  private later(fn: () => void, ms: number) {
    const t = setTimeout(() => { this.timers.delete(t); if (!this.stopped) fn(); }, ms);
    this.timers.add(t);
  }

  private async loop(matchId: string, epoch: number) {
    if (this.stopped || epoch !== this.epoch) return;
    const started = Date.now();
    try {
      await this.bowl(matchId);
    } catch (e) {
      console.error(`Ball failed in ${matchId}:`, (e as Error).message);
    }
    this.later(() => void this.loop(matchId, epoch), Math.max(20, this.intervalMs - (Date.now() - started)));
  }

  /** Bowls one ball: state, ball and points are committed together, and only then broadcast. */
  async bowl(matchId: string, choose: (s: GameState) => Delivery = nextDelivery): Promise<BallEvent> {
    const { event, state, settled } = await this.db.tx(async (q) => {
      const [row] = await q.query<{ state: GameState }>('SELECT state FROM matches WHERE id = $1 FOR UPDATE', [matchId]);
      const before = advance(row.state);
      const { state, event } = applyDelivery(before, choose(before), new Date().toISOString());
      event.commentary = ruleLine(event);
      event.commentarySource = 'rules';
      event.nextOver = nextOver(state);
      await q.query('UPDATE matches SET state = $2, last_seq = $3 WHERE id = $1', [matchId, JSON.stringify(state), state.seq]);
      await q.query(
        'INSERT INTO balls (match_id, seq, game, innings, over_no, runs, is_wicket, event) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [matchId, event.seq, event.game, event.innings, event.over, event.runs, event.isWicket, JSON.stringify(event)]);
      const settled = await settle(q, matchId, event);
      if (event.inningsEnded) {
        const s = summarise(state, currentInnings(state));
        await q.query('INSERT INTO innings_summaries VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [matchId, s.game, s.innings, JSON.stringify(s)]);
      }
      if (state.result) {
        const scores = state.innings.map((i) => ({ team: teamOf(state, i.battingTeam).name, short: teamOf(state, i.battingTeam).short, ...scoreLine(i) }));
        await q.query('INSERT INTO games (match_id, game, result, winner, scores) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
          [matchId, state.game, state.result.text, state.result.winner, JSON.stringify(scores)]);
      }
      return { event, state, settled };
    });
    this.bus.publish({ matchId, kind: 'ball', payload: event });
    this.commentator.add(event, state.teams);
    void this.afterBall(matchId, event, state, settled).catch((e) => console.error('After ball:', e.message));
    return event;
  }

  /** Work that must never hold up the next ball. */
  private async afterBall(matchId: string, event: BallEvent, state: GameState, settled: number) {
    if (settled) {
      this.bus.publish({ matchId, kind: 'leaderboard', payload: {
        type: 'leaderboard', matchId, game: event.game, innings: event.innings, over: event.over,
        runs: event.live.over.runs, leaderboard: await leaderboard(this.db, matchId, null, 20),
      } });
    }
    if (!event.inningsEnded) return;
    const innings = currentInnings(state);
    const base = summarise(state, innings);
    const summary = await polish(this.llm, base, state);
    if (summary !== base) {
      await this.db.query('UPDATE innings_summaries SET summary = $4 WHERE match_id = $1 AND game = $2 AND innings = $3',
        [matchId, summary.game, summary.innings, JSON.stringify(summary)]);
    }
    this.bus.publish({ matchId, kind: 'summary', payload: { type: 'innings_summary', matchId, ...summary } });
    if (state.result) {
      const oldest = state.game - this.retainGames;
      await this.db.query('DELETE FROM balls WHERE match_id = $1 AND game <= $2', [matchId, oldest]);
      await this.db.query('DELETE FROM innings_summaries WHERE match_id = $1 AND game <= $2', [matchId, oldest]);
      await this.db.query('DELETE FROM chat_messages WHERE match_id = $1 AND id < (SELECT coalesce(max(id),0) - 5000 FROM chat_messages WHERE match_id = $1)', [matchId]);
    }
  }

  stop() {
    this.stopped = true;
    this.epoch++;
    this.timers.forEach(clearTimeout);
  }
}
