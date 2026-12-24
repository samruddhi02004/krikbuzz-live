import type { Queryable } from './db.ts';
import {
  BUCKETS, OVERS_PER_INNINGS, bucketOf, currentInnings, overStatus, pointsFor, type BallEvent, type Bucket, type GameState,
} from './cricket.ts';

export interface OverRef { game: number; innings: 1 | 2; over: number }
export type Window = 'open' | 'locked' | 'too-early' | 'invalid';

/** Fans may predict the next over, or the one after it. Anything already started is locked. */
const LOOKAHEAD = 2;

export function windowFor(s: GameState, p: OverRef): Window {
  if (p.over < 1 || p.over > OVERS_PER_INNINGS) return 'invalid';
  const i = currentInnings(s);
  const now = overStatus(s);
  const order = (o: OverRef) => o.game * 1000 + o.innings * 100 + o.over;
  const next = { game: s.game, innings: now.innings, over: now.over + (now.started ? 1 : 0) };
  if (order(p) < order(next)) return 'locked';
  if (p.game === s.game && p.innings === i.innings) {
    if (i.complete) return 'locked';
    return p.over < next.over + LOOKAHEAD ? 'open' : 'too-early';
  }
  const following = after(s);
  const isFollowing = p.game === following.game && p.innings === following.innings && p.over === 1;
  const nearlyDone = i.complete || i.wickets >= 7 || now.over >= OVERS_PER_INNINGS - 1
    || (i.target !== null && i.target - i.runs <= 24);
  return isFollowing && nearlyDone ? 'open' : 'too-early';
}

const after = (s: GameState): OverRef => currentInnings(s).innings === 1
  ? { game: s.game, innings: 2, over: 1 }
  : { game: s.game + 1, innings: 1, over: 1 };

/** The over the app should offer right now. */
export function nextOver(s: GameState): OverRef {
  const i = currentInnings(s);
  const now = overStatus(s);
  const over = now.over + (now.started ? 1 : 0);
  return i.complete || over > OVERS_PER_INNINGS ? after(s) : { game: s.game, innings: now.innings, over };
}

/**
 * Settles an over inside the same transaction that stores its last ball,
 * so points can never disagree with the feed. Returns how many predictions changed.
 */
export async function settle(q: Queryable, matchId: string, e: BallEvent): Promise<number> {
  if (!e.overEnded) return 0;
  const runs = e.live.over.runs;
  const actual = bucketOf(runs);
  const points = BUCKETS.map((b) => pointsFor(b, actual));
  const scored = await q.query(
    `UPDATE predictions SET status = 'scored', actual_runs = $5,
       points = CASE bucket WHEN '0-5' THEN $6::smallint WHEN '6-10' THEN $7::smallint ELSE $8::smallint END
     WHERE match_id = $1 AND game = $2 AND innings = $3 AND over_no = $4 AND status = 'pending' RETURNING id`,
    [matchId, e.game, e.innings, e.over, runs, ...points],
  );
  if (!e.inningsEnded) return scored.length;
  // The innings finished early: overs that will never be bowled cost nobody anything.
  const voided = await q.query(
    `UPDATE predictions SET status = 'void' WHERE match_id = $1 AND game = $2 AND innings = $3 AND status = 'pending' RETURNING id`,
    [matchId, e.game, e.innings],
  );
  return scored.length + voided.length;
}

export interface BoardRow { rank: number; userId: string; name: string; points: number; correct: number; predictions: number }

export async function leaderboard(q: Queryable, matchId: string, game: number | null, limit = 50): Promise<BoardRow[]> {
  return q.query<BoardRow>(
    `SELECT rank() OVER (ORDER BY sum(p.points) DESC)::int AS rank, p.user_id AS "userId", u.name,
       sum(p.points)::int AS points, (count(*) FILTER (WHERE p.points = 10))::int AS correct,
       (count(*) FILTER (WHERE p.status <> 'void'))::int AS predictions
     FROM predictions p JOIN users u ON u.id = p.user_id
     WHERE p.match_id = $1 AND ($2::int IS NULL OR p.game = $2::int)
     GROUP BY p.user_id, u.name ORDER BY points DESC, correct DESC, min(p.id) LIMIT $3`,
    [matchId, game, limit],
  );
}
export type { Bucket };
