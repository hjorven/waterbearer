// One next step at a time (review 06 H5). The "Next" line, the manicule on a plate or ledger row and the
// ghost hand all read this one answer, so they never point in different directions. A step only names
// a plate that is really there (not a preview, not hidden in the early game).
// Order (plan v2 c.2, "Jetzt-Ziele"): crank the well -> carry to a house -> what you can buy, where
//   phase 1: the chapter goal (carrier) as soon as it can be bought, else leather bucket, yoke, best buy;
//   from phase 2 (the jug is there): the jug's best buy, so line, manicule and jug agree;
//   then the chapter goal (saving towards it), then the cheapest plate; else "keep carrying water".
import { bestBuy } from '../core/buy';
import { income } from '../core/economy';
import { goalsOf, phaseOf, type Goal } from '../core/phases';
import type { Game } from '../core/state';
import type { Offer } from './offers';

export interface Step {
  /** Goal for the line ('goal.now.*' or 'goal.land.*'), null = no line. */
  goal: Goal | null;
  /** Plate or ledger row the step points at ('type:carrier', 'up:bucket'), null = none. */
  key: string | null;
}

/**
 * @param shown offers that are on screen as real plates (previews and upcoming plates are ignored)
 * @param holding the hand holds a full bucket
 */
export function nextStep(g: Game, shown: Offer[], holding: boolean, idleSeconds: number): Step {
  const c = g.city;
  const goals = goalsOf(c, idleSeconds);
  const now = goals.now;
  if (!now) return { goal: null, key: null };
  if (now.key === 'goal.now.crank') return { goal: holding ? { key: 'goal.now.carry' } : now, key: null };
  if (holding && c.count.carrier === 0) return { goal: { key: 'goal.now.carry' }, key: null };
  if (now.key.startsWith('goal.land.')) return { goal: now, key: null };

  const real = shown.filter((o) => !o.preview && o.unlockAt === undefined);
  const find = (key: string | null) => (key ? real.find((o) => o.key === key) ?? null : null);
  const next = (o: Offer): Step => ({ goal: { key: 'goal.now.next', vars: { id: o.id, kind: o.kind }, target: { kind: o.kind, id: o.id } }, key: o.key });
  const ch = goals.chapter.target;
  const chOffer = ch && (ch.kind === 'type' || ch.kind === 'upgrade') && ch.id ? find(`${ch.kind === 'type' ? 'type' : 'up'}:${ch.id}`) : null;
  const ph = phaseOf(c);

  if (ph === 1) {
    if (chOffer && chOffer.ok) return next(chOffer);
    const bucket = find('up:bucket');
    if (bucket) return { goal: { key: 'goal.now.bucket', target: { kind: 'upgrade', id: 'bucket' } }, key: bucket.key };
    const yoke = find('up:yoke');
    if (yoke) return { goal: { key: 'goal.now.yoke', target: { kind: 'upgrade', id: 'yoke' } }, key: yoke.key };
  }
  const b = bestBuy(c);
  const bo = b ? find(`${b.kind === 'type' ? 'type' : 'up'}:${b.id}`) : null;
  if (b && bo) {
    if (b.kind === 'upgrade' && !b.ready) {
      const s = Math.max(0, Math.ceil((b.cost - c.coins) / Math.max(income(c), 1e-9)));
      return { goal: { key: 'goal.now.saving', vars: { id: b.id, s }, target: { kind: 'upgrade', id: b.id } }, key: bo.key };
    }
    return next(bo);
  }
  if (chOffer) return next(chOffer);
  const cheapest = [...real].sort((x, y) => x.cost - y.cost)[0];
  if (cheapest) return next(cheapest);
  return { goal: ph === 1 ? { key: 'goal.now.earn' } : null, key: null };
}

/**
 * Chapter line key that agrees with the next step (review 3): at a town's start, while the next step is
 * to crank the well or carry the bucket, chapter I speaks of that, not of the carrier to come.
 */
export function chapterKey(step: Step | null, chapter: { key: string; chapter: number }): string {
  const k = step?.goal?.key;
  if (chapter.chapter === 1 && chapter.key === 'goal.ch1' && (k === 'goal.now.crank' || k === 'goal.now.carry')) return 'goal.ch1start';
  return chapter.key;
}
