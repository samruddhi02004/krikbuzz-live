import type { BallEvent, Team } from './cricket.ts';
import type { Llm } from './llm.ts';
import { isGrounded } from './grounding.ts';

const pick = (options: string[], seq: number) => options[(seq * 7 + (seq >> 3)) % options.length];

/** An instant line written from the ball data. Every ball has one, whatever happens to the AI service. */
export function ruleLine(e: BallEvent): string {
  const { batter: { name: bat }, bowler: { name: bowl }, seq } = e;
  if (e.wicket) {
    const { kind, howOut } = e.wicket;
    const how = {
      bowled: [`Bowled! ${bowl} beats ${bat} and hits the stumps.`, `Through the gate and into the stumps. ${bat} is bowled by ${bowl}.`],
      caught: [`In the air and taken! ${bat} has to go, ${howOut}.`, `${bat} doesn't get enough on it. Out, ${howOut}.`],
      lbw: [`Trapped in front! ${bowl} has ${bat} lbw.`, `Big appeal, and up goes the finger. ${bat} is lbw to ${bowl}.`],
      'run out': [`Direct trouble between the wickets. ${bat} is ${howOut}.`, `They chance a run that was never there. ${bat} is ${howOut}.`],
      stumped: [`Down the pitch, beaten, and stumped. ${bowl} gets ${bat}.`, `${bat} is out of the crease and the bails are off. Out, ${howOut}.`],
    }[kind];
    return pick(how, seq);
  }
  if (e.extraType === 'wide') return e.extras > 1 ? `Wide, and it races away to the rope. ${e.extras} wides from ${bowl}.` : pick([`${bowl} strays down leg. Wide.`, `Too far outside off from ${bowl}. Wide.`], seq);
  if (e.extraType === 'noball') return `${bowl} oversteps. No-ball${e.batRuns ? `, and ${bat} takes ${e.batRuns} off it` : ''}. Free hit to come.`;
  if (e.extraType === 'bye') return e.extras === 4 ? `Past everyone and away for ${e.extras} byes.` : `Beats bat and keeper, and they steal a bye.`;
  if (e.extraType === 'legbye') return `Off the pads of ${bat}, and they scamper a leg bye.`;
  switch (e.batRuns) {
    case 0: return pick([`${bat} defends. No run.`, `Good ball from ${bowl}, and ${bat} can't get it away.`, `Pushed straight to the fielder. Dot ball.`, `${bowl} beats the outside edge.`, `Tight line from ${bowl}. No run.`], seq);
    case 1: return pick([`${bat} works it into the gap for a single.`, `Tapped to the off side, and they jog the single.`, `${bat} drops it softly and takes a quick one.`, `Down the ground for one.`], seq);
    case 2: return pick([`${bat} places it wide of the fielder and they come back for the second.`, `Good running. Two more to ${bat}.`], seq);
    case 3: return `Pulled in just short of the rope. They run three.`;
    case 4: return pick([`${bat} finds the gap and beats the fielder to the rope. Four!`, `Cracked through the covers by ${bat}. Four!`, `Short from ${bowl}, and ${bat} pulls it away for four.`, `Fine off the face of the bat, and it runs away for four.`], seq);
    default: return pick([`${bat} gets under it and sends it into the crowd. Six!`, `Clean strike from ${bat}. That's six all the way.`, `${bowl} misses the length, and ${bat} launches it for six.`], seq);
  }
}

const SYSTEM = `You write live cricket commentary. You get a JSON list of balls. For each ball write ONE vivid line of at most 18 words.
Use only the facts in that ball's object. Never add a number, player, milestone, statistic or event that is not in it.
Do not use he, she, him or her. Do not say a wicket fell unless "wicket" is present.
Reply with JSON only: {"lines":[{"id":<id>,"text":"..."}]}`;

const factsFor = (e: BallEvent, id: number) => {
  const row = e.live.batting.find((b) => b.id === e.batter.id)!;
  return {
    id, batter: e.batter.name, bowler: e.bowler.name, runsOffBall: e.runs, extraType: e.extraType,
    wicket: e.wicket?.howOut, batterNow: { runs: row.runs, balls: row.balls },
    score: `${e.score.runs}/${e.score.wickets}`, over: e.label, needed: e.score.needed ?? undefined, ballsLeft: e.score.ballsLeft,
  };
};
const WICKET_WORDS = /\b(wicket falls|dismiss\w*|caught|stumped|lbw|clean bowled|is out|is gone)\b/i;

/** A finished line is checked against its ball's own data before anyone sees it. */
export function acceptLine(text: unknown, e: BallEvent, teams: Team[]): string | null {
  if (typeof text !== 'string') return null;
  const line = text.trim().replace(/\s+/g, ' ');
  if (line.length < 5 || line.length > 200) return null;
  const { id: _id, ...facts } = factsFor(e, 0);
  if (!isGrounded(line, facts, teams)) return null;
  if (!e.isWicket && WICKET_WORDS.test(line)) return null;
  // The ball itself decides what "four" and "six" can mean.
  if (/\b(four|boundary)\b/i.test(line) && e.batRuns !== 4 && e.extras < 4) return null;
  if (/\b(six|maximum)\b/i.test(line) && e.batRuns !== 6) return null;
  return line;
}

/**
 * Upgrades rule lines to AI lines in small batches, off the ball loop.
 * Balls are broadcast before they get here, so a slow or failing model cannot delay the feed.
 */
export class Commentator {
  private queue: { e: BallEvent; teams: Team[] }[] = [];
  private busy = false;
  private timer: NodeJS.Timeout;

  constructor(
    private llm: Llm, intervalMs: number,
    private watched: (matchId: string) => boolean,
    private save: (e: BallEvent, text: string) => Promise<void>,
  ) {
    this.timer = setInterval(() => void this.flush(), Math.max(500, intervalMs));
  }

  add(e: BallEvent, teams: Team[]) {
    // Free AI tiers are small, so they are only spent while somebody is watching.
    if (this.llm.enabled && this.watched(e.matchId)) this.queue.push({ e, teams });
    if (this.queue.length > 24) this.queue.splice(0, this.queue.length - 24);
  }

  async flush() {
    if (this.busy || !this.queue.length) return;
    this.busy = true;
    const batch = this.queue.splice(0, 12);
    try {
      const out = await this.llm.json(SYSTEM, batch.map(({ e }, k) => factsFor(e, k + 1)), 12_000);
      for (const l of Array.isArray(out?.lines) ? out.lines : []) {
        const item = batch[Number(l?.id) - 1];
        const text = item && acceptLine(l.text, item.e, item.teams);
        if (text) await this.save(item.e, text);
      }
    } catch (e) {
      console.error('Commentary:', (e as Error).message);
    } finally {
      this.busy = false;
    }
  }

  stop() { clearInterval(this.timer); }
}
