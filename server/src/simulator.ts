import { currentInnings, OVERS_PER_INNINGS, BALLS_PER_OVER, teamOf, type Delivery, type GameState, type Role } from './cricket.ts';

/** Chance of each outcome for a specialist batter, before the match situation is applied. */
const BASE = { '0': 33, '1': 36, '2': 7, '3': 0.6, '4': 12, '6': 5.5, W: 4.6, wide: 3.2, noball: 0.5, bye: 0.7, legbye: 1.4 };
type Outcome = keyof typeof BASE;
const SKILL: Record<Role, number> = { bat: 1, keep: 0.95, all: 0.85, bowl: 0.5 };

function pick<T extends string>(weights: Record<T, number>, rng: () => number): T {
  const entries = Object.entries(weights) as [T, number][];
  let roll = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [key, w] of entries) if ((roll -= w) < 0) return key;
  return entries[0][0];
}

/** Rolls the next ball: powerplay, death overs, chase pressure and batting skill all shift the odds. */
export function nextDelivery(s: GameState, rng: () => number = Math.random): Delivery {
  const i = currentInnings(s);
  const w = { ...BASE };
  const skill = SKILL[teamOf(s, i.battingTeam).players.find((p) => p.id === i.striker)!.role];
  const over = Math.floor(i.legalBalls / BALLS_PER_OVER);
  let attack = over < 6 ? 1.15 : over >= 16 ? 1.5 : 0.95;
  if (i.target !== null) {
    const ballsLeft = OVERS_PER_INNINGS * BALLS_PER_OVER - i.legalBalls;
    const required = ((i.target - i.runs) * 6) / Math.max(1, ballsLeft);
    attack *= Math.min(1.45, Math.max(0.85, required / 8.5));
  }
  w['4'] *= attack * skill;
  w['6'] *= attack * attack * skill;
  w.W *= Math.sqrt(attack) / skill;
  w['0'] /= Math.sqrt(attack) * Math.sqrt(skill);
  if (i.freeHit) w.W *= 0.08;
  return outcome(pick(w, rng), s, rng);
}

export function outcome(kind: string, s: GameState, rng: () => number = Math.random): Delivery {
  const i = currentInnings(s);
  const none = { batRuns: 0, extras: 0, extraType: null, wicket: null };
  switch (kind) {
    case 'W': {
      const fielders = teamOf(s, i.bowlingTeam).players;
      const keeper = fielders.find((p) => p.role === 'keep')!;
      const wicketKind = i.freeHit ? 'run out'
        : pick({ caught: 58, bowled: 20, lbw: 12, 'run out': 6, stumped: 4 }, rng);
      const fielderId = wicketKind === 'stumped' ? keeper.id : fielders[Math.floor(rng() * fielders.length)].id;
      return { ...none, wicket: { kind: wicketKind, fielderId } };
    }
    case 'wide': return { ...none, extras: rng() < 0.06 ? 5 : 1, extraType: 'wide' };
    case 'noball': return { ...none, batRuns: rng() < 0.3 ? 4 : rng() < 0.5 ? 1 : 0, extras: 1, extraType: 'noball' };
    case 'bye': return { ...none, extras: rng() < 0.15 ? 4 : 1, extraType: 'bye' };
    case 'legbye': return { ...none, extras: 1, extraType: 'legbye' };
    default: return { ...none, batRuns: Number(kind) };
  }
}
