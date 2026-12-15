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
