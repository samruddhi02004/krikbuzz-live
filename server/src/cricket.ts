/**
 * The rules of cricket, as pure functions. Nothing here touches the clock,
 * the network or the database, so every scoring rule can be unit tested.
 *
 * Overs are numbered from 1 everywhere in the API ("over": 5 is the fifth over).
 * `label` carries the way fans write it: the third legal ball of over 5 is "4.3".
 */
export const BALLS_PER_OVER = 6;
export const OVERS_PER_INNINGS = 20;
export const MAX_WICKETS = 10;

export type Role = 'bat' | 'keep' | 'all' | 'bowl';
export interface Player { id: string; name: string; role: Role }
export interface Team { id: string; name: string; short: string; players: Player[] }

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye';
export type WicketKind = 'bowled' | 'caught' | 'lbw' | 'run out' | 'stumped';

/** What physically happened. Everything else is derived from this. */
export interface Delivery {
  batRuns: number;
  extras: number;
  extraType: ExtraType | null;
  wicket: { kind: WicketKind; fielderId?: string } | null;
}

export interface BatterRow {
  id: string; name: string; runs: number; balls: number; fours: number; sixes: number;
  out: boolean; howOut: string | null;
}
export interface BowlerRow {
  id: string; name: string; balls: number; runs: number; wickets: number; maidens: number; dots: number;
}
export interface OverRow { over: number; runs: number; wickets: number; bowler: string; complete: boolean; balls: string[] }
export interface FallOfWicket { wicket: number; runs: number; label: string; batter: string }

export interface Innings {
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  extras: { wides: number; noballs: number; byes: number; legbyes: number; total: number };
  target: number | null;
  striker: string;
  nonStriker: string;
  bowler: string;
  batting: BatterRow[];
  bowling: BowlerRow[];
  overs: OverRow[];
  fow: FallOfWicket[];
  partnership: { runs: number; balls: number };
  freeHit: boolean;
  complete: boolean;
}

export interface GameState {
  matchId: string;
  game: number;
  teams: [Team, Team];
  innings: Innings[];
  seq: number;
  result: { winner: string | null; text: string } | null;
}

export interface ScoreLine {
  runs: number; wickets: number; legalBalls: number; overs: string; runRate: number;
  target: number | null; needed: number | null; ballsLeft: number; requiredRate: number | null;
}

export interface BallEvent {
  type: 'ball';
  seq: number;
  matchId: string;
  game: number;
  innings: 1 | 2;
  over: number;
  ball: number;
  label: string;
  battingTeam: string;
  batter: { id: string; name: string };
  bowler: { id: string; name: string };
  /** Total runs added to the team score by this ball. */
  runs: number;
  batRuns: number;
  extras: number;
  extraType: ExtraType | null;
  isLegal: boolean;
  isWicket: boolean;
  wicket: { kind: WicketKind; playerId: string; player: string; howOut: string } | null;
  chip: string;
  freeHit: boolean;
  score: ScoreLine;
  /** Rows this ball changed, so a client can keep the full scorecard without refetching it. */
  live: {
    striker: string; nonStriker: string; bowler: string;
    batting: BatterRow[]; bowling: BowlerRow[];
    over: OverRow; partnership: { runs: number; balls: number };
    extras: Innings['extras']; freeHit: boolean; fow: FallOfWicket | null;
  };
  overEnded: boolean;
  inningsEnded: boolean;
  result: { winner: string | null; text: string } | null;
  commentary: string | null;
  commentarySource: 'ai' | 'rules' | null;
  /** The over fans can predict after this ball. */
  nextOver?: { game: number; innings: 1 | 2; over: number };
  ts: string;
}

export const oversText = (balls: number) => `${Math.floor(balls / BALLS_PER_OVER)}.${balls % BALLS_PER_OVER}`;
export const rate = (runs: number, balls: number) => (balls === 0 ? 0 : Math.round((runs * 600) / balls) / 100);
export const strikeRate = (runs: number, balls: number) => (balls === 0 ? 0 : Math.round((runs * 1000) / balls) / 10);

export const BUCKETS = ['0-5', '6-10', '11+'] as const;
export type Bucket = (typeof BUCKETS)[number];
export const bucketOf = (runs: number): Bucket => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');
export function pointsFor(prediction: Bucket, actual: Bucket): number {
  const gap = Math.abs(BUCKETS.indexOf(prediction) - BUCKETS.indexOf(actual));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}

const newBatter = (p: Player): BatterRow =>
  ({ id: p.id, name: p.name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, howOut: null });

/** Five bowlers, four overs each at most, and never two overs in a row. */
function pickBowler(team: Team, rows: BowlerRow[], previous: string | null, oversDone: number): Player {
  const attack = team.players.filter((p) => p.role === 'bowl' || p.role === 'all').slice(0, 6);
  const ballsOf = (id: string) => rows.find((r) => r.id === id)?.balls ?? 0;
  const oversRemaining = OVERS_PER_INNINGS - oversDone;
  const options = attack.filter((p) => p.id !== previous && ballsOf(p.id) < 4 * BALLS_PER_OVER);
  // Spread the work: whoever has the most overs left goes first, which can never run out of bowlers.
  options.sort((a, b) => ballsOf(a.id) - ballsOf(b.id) || attack.indexOf(a) - attack.indexOf(b));
  const pick = options[0];
  if (!pick) throw new Error(`No bowler available with ${oversRemaining} overs left`);
  return pick;
}

function newInnings(n: 1 | 2, batting: Team, bowling: Team, target: number | null): Innings {
  const [a, b] = batting.players;
  const first = pickBowler(bowling, [], null, 0);
  return {
    innings: n, battingTeam: batting.id, bowlingTeam: bowling.id, runs: 0, wickets: 0, legalBalls: 0,
    extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 }, target,
    striker: a.id, nonStriker: b.id, bowler: first.id,
    batting: [newBatter(a), newBatter(b)],
    bowling: [{ id: first.id, name: first.name, balls: 0, runs: 0, wickets: 0, maidens: 0, dots: 0 }],
    overs: [], fow: [], partnership: { runs: 0, balls: 0 }, freeHit: false, complete: false,
  };
}

export function newGame(matchId: string, teams: [Team, Team], game: number, seq: number): GameState {
  // Teams take turns to bat first.
  const first = game % 2 === 1 ? 0 : 1;
  return {
    matchId, game, teams, seq, result: null,
    innings: [newInnings(1, teams[first], teams[1 - first], null)],
  };
}

export const teamOf = (s: GameState, id: string) => s.teams.find((t) => t.id === id)!;
export const currentInnings = (s: GameState) => s.innings[s.innings.length - 1];

export function scoreLine(i: Innings): ScoreLine {
  const ballsLeft = OVERS_PER_INNINGS * BALLS_PER_OVER - i.legalBalls;
  const needed = i.target === null ? null : Math.max(0, i.target - i.runs);
  return {
    runs: i.runs, wickets: i.wickets, legalBalls: i.legalBalls, overs: oversText(i.legalBalls),
    runRate: rate(i.runs, i.legalBalls), target: i.target, needed, ballsLeft,
    requiredRate: needed === null || i.complete || ballsLeft === 0 ? null : rate(needed, ballsLeft),
  };
}

function chipFor(d: Delivery): string {
  if (d.wicket) return 'W';
  if (d.extraType === 'wide') return d.extras > 1 ? `${d.extras}wd` : 'wd';
  if (d.extraType === 'noball') return d.batRuns ? `${d.batRuns}nb` : 'nb';
  if (d.extraType === 'bye') return `${d.extras}b`;
  if (d.extraType === 'legbye') return `${d.extras}lb`;
  return String(d.batRuns);
}

function dismissalText(kind: WicketKind, bowler: string, fielder?: string): string {
  switch (kind) {
    case 'bowled': return `b ${bowler}`;
    case 'lbw': return `lbw b ${bowler}`;
    case 'caught': return fielder && fielder !== bowler ? `c ${fielder} b ${bowler}` : `c & b ${bowler}`;
    case 'stumped': return `st ${fielder ?? 'keeper'} b ${bowler}`;
    case 'run out': return `run out (${fielder ?? 'fielder'})`;
  }
}

/** The over the next ball belongs to, and whether that over has already started. */
export function overStatus(s: GameState): { innings: 1 | 2; over: number; started: boolean } {
  const i = currentInnings(s);
  const last = i.overs[i.overs.length - 1];
  if (last && !last.complete) return { innings: i.innings, over: last.over, started: true };
  return { innings: i.innings, over: (last?.over ?? 0) + 1, started: false };
}

/**
 * Applies one delivery. Returns a new state and the event to store and broadcast.
 * When an innings or game ends, the state still shows the finished innings;
 * `advance` moves on just before the next ball.
 */
export function applyDelivery(prev: GameState, d: Delivery, ts: string): { state: GameState; event: BallEvent } {
  if (currentInnings(prev).complete) throw new Error('Innings is complete: call advance first');
  const s: GameState = structuredClone(prev);
  const i = currentInnings(s);
  const batTeam = teamOf(s, i.battingTeam);
  const bowlTeam = teamOf(s, i.bowlingTeam);
  const isLegal = d.extraType !== 'wide' && d.extraType !== 'noball';
  const runs = d.batRuns + d.extras;
  const wasFreeHit = i.freeHit;

  let over = i.overs[i.overs.length - 1];
  if (!over || over.complete) {
    over = { over: (over?.over ?? 0) + 1, runs: 0, wickets: 0, bowler: i.bowler, complete: false, balls: [] };
    i.overs.push(over);
  }
  const striker = i.batting.find((b) => b.id === i.striker)!;
  const nonStriker = i.batting.find((b) => b.id === i.nonStriker)!;
  const bowler = i.bowling.find((b) => b.id === i.bowler)!;
  const legalBefore = i.legalBalls;

  i.runs += runs;
  i.partnership.runs += runs;
  if (isLegal) { i.legalBalls++; bowler.balls++; i.partnership.balls++; }
  if (d.extraType !== 'wide') striker.balls++;
  striker.runs += d.batRuns;
  if (d.batRuns === 4) striker.fours++;
  if (d.batRuns === 6) striker.sixes++;
  const key = { wide: 'wides', noball: 'noballs', bye: 'byes', legbye: 'legbyes' } as const;
  if (d.extraType) { i.extras[key[d.extraType]] += d.extras; i.extras.total += d.extras; }
  // Byes and leg byes are not charged to the bowler.
  const conceded = d.batRuns + (isLegal ? 0 : d.extras);
  bowler.runs += conceded;
  if (isLegal && conceded === 0) bowler.dots++;
  over.runs += runs;
  const chip = chipFor(d);
  over.balls.push(chip);

  const ballInOver = Math.min(BALLS_PER_OVER, (legalBefore % BALLS_PER_OVER) + 1);
  const label = `${over.over - 1}.${ballInOver}`;

  let wicket: BallEvent['wicket'] = null;
  let fow: FallOfWicket | null = null;
  const touched = new Set([striker.id, nonStriker.id]);
  if (d.wicket) {
    const fielder = bowlTeam.players.find((p) => p.id === d.wicket!.fielderId)?.name;
    const howOut = dismissalText(d.wicket.kind, bowler.name, fielder);
    striker.out = true;
    striker.howOut = howOut;
    i.wickets++;
    over.wickets++;
    if (d.wicket.kind !== 'run out') bowler.wickets++;
    wicket = { kind: d.wicket.kind, playerId: striker.id, player: striker.name, howOut };
    fow = { wicket: i.wickets, runs: i.runs, label, batter: striker.name };
    i.fow.push(fow);
    i.partnership = { runs: 0, balls: 0 };
    if (i.wickets < MAX_WICKETS) {
      const next = batTeam.players[i.batting.length];
      i.batting.push(newBatter(next));
      i.striker = next.id;
      touched.add(next.id);
    }
  } else {
    // Batters cross on odd running. A wide's or no-ball's one-run penalty is not run.
    const run = d.batRuns + (d.extraType === 'wide' || d.extraType === 'noball' ? d.extras - 1 : d.extras);
    if (run % 2 === 1) [i.striker, i.nonStriker] = [i.nonStriker, i.striker];
  }
  i.freeHit = d.extraType === 'noball' || (wasFreeHit && d.extraType === 'wide');

  const overDone = isLegal && i.legalBalls % BALLS_PER_OVER === 0;
  const chased = i.target !== null && i.runs >= i.target;
  i.complete = i.wickets >= MAX_WICKETS || i.legalBalls >= OVERS_PER_INNINGS * BALLS_PER_OVER || chased;
  const overEnded = overDone || i.complete;
  const bowlersTouched = new Set([bowler.id]);
  if (overDone) {
    // A maiden concedes nothing charged to the bowler; the over's own tally includes byes.
    const chargeable = over.balls.every((c) => c === '0' || c === 'W' || /^\d+(b|lb)$/.test(c));
    if (chargeable) bowler.maidens++;
  }
  if (overEnded) over.complete = true;
  const overSnapshot = structuredClone(over);
  if (overDone && !i.complete) {
    [i.striker, i.nonStriker] = [i.nonStriker, i.striker];
    const next = pickBowler(bowlTeam, i.bowling, bowler.id, over.over);
    if (!i.bowling.some((b) => b.id === next.id)) {
      i.bowling.push({ id: next.id, name: next.name, balls: 0, runs: 0, wickets: 0, maidens: 0, dots: 0 });
    }
    i.bowler = next.id;
    bowlersTouched.add(next.id);
  }

  if (i.complete && i.innings === 2) s.result = decide(s);
  s.seq = prev.seq + 1;

  const event: BallEvent = {
    type: 'ball', seq: s.seq, matchId: s.matchId, game: s.game, innings: i.innings,
    over: over.over, ball: ballInOver, label, battingTeam: i.battingTeam,
    batter: { id: striker.id, name: striker.name }, bowler: { id: bowler.id, name: bowler.name },
    runs, batRuns: d.batRuns, extras: d.extras, extraType: d.extraType,
    isLegal, isWicket: !!d.wicket, wicket, chip, freeHit: wasFreeHit,
    score: scoreLine(i),
    live: structuredClone({
      striker: i.striker, nonStriker: i.nonStriker, bowler: i.bowler,
      batting: i.batting.filter((b) => touched.has(b.id)),
      bowling: i.bowling.filter((b) => bowlersTouched.has(b.id)),
      over: overSnapshot, partnership: i.partnership, extras: i.extras, freeHit: i.freeHit, fow,
    }),
    overEnded, inningsEnded: i.complete, result: s.result, commentary: null, commentarySource: null, ts,
  };
  return { state: s, event };
}

function decide(s: GameState): GameState['result'] {
  const [a, b] = s.innings;
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (b.runs >= b.target!) {
    return { winner: b.battingTeam, text: `${teamOf(s, b.battingTeam).name} won by ${plural(MAX_WICKETS - b.wickets, 'wicket')}` };
  }
  if (b.runs === a.runs) return { winner: null, text: 'Match tied' };
  return { winner: a.battingTeam, text: `${teamOf(s, a.battingTeam).name} won by ${plural(a.runs - b.runs, 'run')}` };
}

/** Starts the second innings or the next game when the current innings is over. */
export function advance(s: GameState): GameState {
  const i = currentInnings(s);
  if (!i.complete) return s;
  if (i.innings === 1) {
    const next = structuredClone(s);
    next.innings.push(newInnings(2, teamOf(s, i.bowlingTeam), teamOf(s, i.battingTeam), i.runs + 1));
    return next;
  }
  return newGame(s.matchId, s.teams, s.game + 1, s.seq);
}
