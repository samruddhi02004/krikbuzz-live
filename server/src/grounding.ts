import type { Team } from './cricket.ts';

const WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
};
/** Milestones a model likes to invent. None is ever a supplied fact, so none is allowed. */
const CLAIMS = /\b(century|ton|half[- ]century|hat[- ]trick|record|career|season|first ever|history)\b/i;

export function numbersIn(text: string): number[] {
  const digits = (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const words = (text.toLowerCase().match(/[a-z]+/g) ?? []).map((w) => WORDS[w.replace(/(?<=four|six|seven|eight|nine|ten)(s|es)$/, '')]);
  return [...digits, ...words.filter((n) => n !== undefined)];
}

/**
 * True only when every number and every player named in `text` also appears in `facts`.
 * This is what stops a model from inventing a statistic: a line that fails is thrown away.
 */
export function isGrounded(text: string, facts: unknown, teams: Team[]): boolean {
  const source = JSON.stringify(facts);
  const allowed = new Set(numbersIn(source));
  if (CLAIMS.test(text)) return false;
  if (numbersIn(text).some((n) => !allowed.has(n))) return false;
  return !teams.flatMap((t) => t.players).some((p) =>
    p.name.split(' ').some((part) => new RegExp(`\\b${part}\\b`, 'i').test(text) && !new RegExp(`\\b${part}\\b`, 'i').test(source)));
}
