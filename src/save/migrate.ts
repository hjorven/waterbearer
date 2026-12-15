// Migration chain v0 -> v1 -> ... (design 8.5). Each step takes the record of version n and returns n + 1.
import { SAVE_VERSION, newGame } from '../core/state';

export type Raw = Record<string, unknown>;

/** Fill missing fields from a template without touching present ones. */
export function fillDefaults(target: Raw, template: Raw): Raw {
  for (const [k, v] of Object.entries(template)) {
    if (!(k in target) || target[k] === undefined) target[k] = structuredClone(v);
    else if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
      fillDefaults(target[k] as Raw, v as Raw);
    }
  }
  return target;
}

const STEPS: Record<number, (r: Raw) => Raw> = {
  // v0 (test and early builds): no version field on the record, coins at top level, no cistern.
  0: (r) => {
    const g = newGame(typeof r.seed === 'number' ? r.seed : 1);
    const city = (r.city ?? {}) as Raw;
    if (typeof r.coins === 'number' && city.coins === undefined) city.coins = r.coins;
    delete r.coins;
    r.city = fillDefaults(city, g.city as unknown as Raw);
    r.meta = fillDefaults((r.meta ?? {}) as Raw, g.meta as unknown as Raw);
    r.settings = fillDefaults((r.settings ?? {}) as Raw, g.settings as unknown as Raw);
    if (r.hiddenAt === undefined) r.hiddenAt = null;
    r.v = 1;
    return r;
  },
  // v1 -> v2: big moments waiting to play are kept in the save (meta.momentsPending).
  1: (r) => {
    const meta = (r.meta ?? {}) as Raw;
    if (!Array.isArray(meta.momentsPending)) meta.momentsPending = [];
    r.meta = meta;
    r.v = 2;
    return r;
  },
};

export function migrate(r: Raw): Raw {
  let v = typeof r.v === 'number' ? r.v : 0;
  while (v < SAVE_VERSION) {
    const step = STEPS[v];
    if (!step) throw new Error(`no migration from v${v}`);
    r = step(r);
    v = r.v as number;
  }
  // always fill fields that newer builds of the same version added
  const g = newGame(1);
  fillDefaults(r.city as Raw, g.city as unknown as Raw);
  fillDefaults(r.meta as Raw, g.meta as unknown as Raw);
  fillDefaults(r.settings as Raw, g.settings as unknown as Raw);
  return r;
}

// ---------------------------------------------------------------------------------------------
// "UI 2" (plan v2 g.7): no new version field. New UI data lives in meta.momentsSeen (beat:<id>,
// marker 'ui2') and meta.hints (ghost.*, stage.*, funnel.*). Idempotent; SAVE_VERSION stays 2.
// ---------------------------------------------------------------------------------------------
import type { Game } from '../core/state';
import { TYPE, UPGRADE } from '../core/config';
import { typeThreshold, upgradeCost } from '../core/economy';
import { phaseOf } from '../core/phases';
import { ACCENTS, OLD_WATER_NAMES } from '../ui/colors';

export const UI2 = 'ui2';
export const GHOSTS = ['crank', 'house', 'buy', 'thirst'] as const;

/** Beats whose trigger the save has already passed (plan v2 a.5, a.6). Ids as in game/story.ts. */
export function beatsReached(g: Game): string[] {
  const c = g.city;
  const out: string[] = [];
  const veteran = g.meta.towns > 0;
  const nr = c.nr;
  const ph = phaseOf(c);
  const started = c.stats.buckets > 0 || c.count.carrier > 0 || veteran;
  if (started) out.push('open1', 'open2', 'oldWoman', 'spring');
  if (c.count.carrier > 0 || c.life >= typeThreshold(c, TYPE.carrier) || veteran) out.push('child');
  if (c.count.carrier > 0 || veteran) out.push('firstCarrier');
  for (let p = 2; p <= ph; p++) out.push(`ch${p}@${nr}`);
  if (ph >= 3 || veteran) out.push('neckS', 'neckC', 'neckT');
  if (c.stats.thirsty > 0 || veteran) out.push('thirsty', 'thanks');
  if (c.count.alley > 0 || veteran) out.push('giftAlley');
  if (c.count.carrier >= 10 || c.count.cart > 0 || veteran) out.push('miller');
  if (c.sections > 0 || c.count.channel > 0 || veteran) out.push('plan', 'mason');
  if (c.count.channel > 0 || veteran) out.push('firstWater');
  if (c.stats.leaksFixed + c.stats.leaksAuto > 0 || c.leaks.length > 0 || veteran) out.push('leak');
  if (c.stats.clouds > 0 || veteran) out.push('cloud');
  if (c.count.pipe > 0 || c.life >= typeThreshold(c, TYPE.pipe) || veteran) out.push('hillFamily');
  if (c.upgrades.includes('sewers') || c.life >= 0.3 * upgradeCost(c, UPGRADE.sewers) || veteran) out.push('townBuilder');
  if (c.complete) out.push(`complete@${nr}`);
  if (nr > 1 && (c.opened || c.stats.buckets > 0)) out.push(`letter@${nr}`);
  for (let k = 1; k < nr; k++) out.push(`complete@${k}`, `letter@${k + 1}`);
  return out;
}

/** Map a v1 water index (old list) to the new list by name; unknown or dropped colours -> 0. */
export function mapWater(old: number): number {
  const name = OLD_WATER_NAMES[old];
  const i = ACCENTS.findIndex((a) => a.name === name);
  return i < 0 ? 0 : i;
}

/** Called after migrate() on every load. Returns true when it changed the save. */
export function upgradeUi2(g: Game): boolean {
  const seen = g.meta.momentsSeen;
  if (seen.includes(UI2)) return false;
  for (const b of beatsReached(g)) if (!seen.includes(`beat:${b}`)) seen.push(`beat:${b}`);
  if (g.city.stats.buckets > 0 || g.city.count.carrier > 0 || g.meta.towns > 0) for (const k of GHOSTS) g.meta.hints[`ghost.${k}`] = 3;
  g.settings.water = mapWater(g.settings.water);
  seen.push(UI2);
  return true;
}

/** A brand new save is UI 2 from the start (no water mapping, nothing seen). */
export function markUi2New(g: Game) {
  if (!g.meta.momentsSeen.includes(UI2)) g.meta.momentsSeen.push(UI2);
}
