import { oversText, rate, strikeRate, teamOf, type GameState, type Innings } from './cricket.ts';
import { isGrounded } from './grounding.ts';
import type { Llm } from './llm.ts';

export interface InningsSummary { game: number; innings: 1 | 2; team: string; headline: string; highlights: string[]; source: 'ai' | 'rules' }

const s = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Every highlight is computed from the scorecard first. The AI may only reword it. */
export function summarise(state: GameState, i: Innings): InningsSummary {
  const team = teamOf(state, i.battingTeam).name;
  const bat = [...i.batting].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const bowl = [...i.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const over = [...i.overs].sort((a, b) => b.runs - a.runs)[0];
  return {
    game: state.game, innings: i.innings, team,
    headline: `${team} finish on ${i.runs}/${i.wickets} in ${oversText(i.legalBalls)} overs, at ${rate(i.runs, i.legalBalls).toFixed(2)} an over.`,
    highlights: [
      `${bat.name} top-scored with ${bat.runs} off ${s(bat.balls, 'ball')}, a strike rate of ${strikeRate(bat.runs, bat.balls)}.`,
      `${bowl.name} was the pick of the bowlers with ${bowl.wickets}/${bowl.runs} from ${oversText(bowl.balls)} overs.`,
      `Over ${over.over} was the most expensive: ${s(over.runs, 'run')} off ${over.bowler === bowl.id ? bowl.name : i.bowling.find((b) => b.id === over.bowler)!.name}.`,
    ],
    source: 'rules',
  };
}

export async function polish(llm: Llm, base: InningsSummary, state: GameState): Promise<InningsSummary> {
  if (!llm.enabled) return base;
  const out = await llm.json(
    `Rewrite each cricket fact as one lively sentence of at most 24 words. Keep every number and name exactly as given, and add none.
Do not use he, she, him or her. Reply with JSON only: {"headline":"...","highlights":["...","...","..."]}`,
    { headline: base.headline, highlights: base.highlights }, 15_000);
  if (!out) return base;
  let changed = false;
  const check = (text: unknown, fact: string) => {
    if (typeof text !== 'string' || text.length > 260 || text.length < 10 || !isGrounded(text, fact, state.teams)) return fact;
    changed = true;
    return text.trim();
  };
  const headline = check(out.headline, base.headline);
  const highlights = base.highlights.map((h, k) => check(out.highlights?.[k], h));
  return { ...base, headline, highlights, source: changed ? 'ai' : 'rules' };
}
