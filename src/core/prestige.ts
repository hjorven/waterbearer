import { KNOWLEDGE_GAIN, KNOWLEDGE_LEAGUE, TALENTS, type TalentId } from './config';
import { newCity, talentsFor, type Game } from './state';

/** Fixed knowledge per completed town (11.1). */
export function knowledgeGain(nr: number): number {
  return nr <= KNOWLEDGE_GAIN.length ? KNOWLEDGE_GAIN[nr - 1] : KNOWLEDGE_LEAGUE;
}

export function newTalents(before: number, after: number): TalentId[] {
  const a = talentsFor(before);
  return TALENTS.filter((t) => after >= t.at && !a.has(t.id)).map((t) => t.id);
}

/** Found the next town. Keeps knowledge, chronicle, achievements, settings. */
export function found(g: Game, seed = (Math.random() * 2 ** 31) | 0): { gain: number; talents: TalentId[] } {
  const c = g.city;
  if (!c.complete) throw new Error('town not complete');
  const gain = knowledgeGain(c.nr);
  const before = g.meta.knowledge;
  g.meta.knowledge += gain;
  g.meta.towns = c.nr;
  if (c.nr >= 6) g.meta.league = c.nr - 5;
  const tal = newTalents(before, g.meta.knowledge);
  g.city = newCity(c.nr + 1, g.meta.knowledge, seed);
  return { gain, talents: tal };
}

export function inLeague(nr: number): boolean {
  return nr > 6;
}
