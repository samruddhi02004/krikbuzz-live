import type { Ball, Innings, Match } from './types';

function upsert<T>(rows: T[], changed: T[], key: (r: T) => unknown): T[] {
  const next = rows.slice();
  for (const row of changed) {
    const at = next.findIndex((r) => key(r) === key(row));
    if (at < 0) next.push(row); else next[at] = row;
  }
  return next;
}

function openInnings(match: Match, ball: Ball): Innings {
  const bowling = match.teams.find((t) => t.id !== ball.battingTeam)!.id;
  return {
    innings: ball.innings, battingTeam: ball.battingTeam, bowlingTeam: bowling, runs: 0, wickets: 0, legalBalls: 0,
    extras: ball.live.extras, target: ball.score.target, striker: '', nonStriker: '', bowler: '', batting: [], bowling: [],
    overs: [], fow: [], partnership: ball.live.partnership, freeHit: false, complete: false,
  };
}

/** Folds one ball into the scorecard, so the whole card stays live without asking the server again. */
export function applyBall(match: Match, ball: Ball): Match {
  if (ball.seq <= match.lastSeq) return match;
  const sameGame = ball.game === match.game;
  const card = sameGame ? match.scorecard : [];
  const before = card.find((i) => i.innings === ball.innings) ?? openInnings(match, ball);
  const { live, score } = ball;
  const innings: Innings = {
    ...before, runs: score.runs, wickets: score.wickets, legalBalls: score.legalBalls,
    extras: live.extras, partnership: live.partnership, freeHit: live.freeHit,
    striker: live.striker, nonStriker: live.nonStriker, bowler: live.bowler,
    batting: upsert(before.batting, live.batting, (r) => r.id),
    bowling: upsert(before.bowling, live.bowling, (r) => r.id),
    overs: upsert(before.overs, [live.over], (r) => r.over),
    fow: live.fow ? upsert(before.fow, [live.fow], (r) => r.wicket) : before.fow,
    complete: ball.inningsEnded,
  };
  const scores = sameGame ? match.scores : [];
  return {
    ...match, game: ball.game, innings: ball.innings, battingTeam: ball.battingTeam, lastSeq: ball.seq, result: ball.result,
    scorecard: upsert(card, [innings], (i) => i.innings),
    scores: upsert(scores, [{ ...score, team: ball.battingTeam }], (s) => s.team),
    summaries: sameGame ? match.summaries : [],
    nextOver: ball.nextOver ?? match.nextOver,
  };
}

export type FeedItem =
  | { kind: 'ball'; key: string; ball: Ball }
  | { kind: 'over'; key: string; ball: Ball }
  | { kind: 'innings'; key: string; ball: Ball };
export type FeedFilter = 'all' | 'boundaries' | 'wickets';

/** Newest first, with a heading over each finished over and innings. */
export function buildFeed(balls: Ball[], filter: FeedFilter): FeedItem[] {
  const items: FeedItem[] = [];
  for (let k = balls.length - 1; k >= 0; k--) {
    const ball = balls[k];
    if (ball.inningsEnded) items.push({ kind: 'innings', key: `i${ball.seq}`, ball });
    if (filter === 'all' && ball.overEnded) items.push({ kind: 'over', key: `o${ball.seq}`, ball });
    const show = filter === 'all' || (filter === 'wickets' ? ball.isWicket : ball.batRuns === 4 || ball.batRuns === 6);
    if (show) items.push({ kind: 'ball', key: `b${ball.seq}`, ball });
  }
  return items;
}

export const teamName = (m: Match, id: string) => m.teams.find((t) => t.id === id)?.name ?? '';
export const teamShort = (m: { teams: { id: string; short: string }[] }, id: string) => m.teams.find((t) => t.id === id)?.short ?? '';
export const surname = (name: string) => name.split(' ').slice(-1)[0];
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
export const overs = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`;
export const bucketText: Record<string, string> = { '0-5': '0 to 5', '6-10': '6 to 10', '11+': '11 or more' };
