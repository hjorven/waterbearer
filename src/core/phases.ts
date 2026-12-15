import { EV, TYPES, UPGRADES, type TypeId } from './config';
import { bestBuy } from './buy';
import { channelProject, has, income, landRule, typeCost, typeThreshold, typeVisible, upgradeCost } from './economy';
import type { City } from './state';

/** Phase starts with the first build of its new channel type (7). */
export function phaseOf(c: City): number {
  if (c.count.aqueduct > 0) return 5;
  if (c.count.pipe > 0) return 4;
  if (c.count.channel > 0) return 3;
  if (c.count.carrier > 0) return 2;
  return 1;
}

export interface Goal {
  key: string;
  vars?: Record<string, string | number>;
  progress?: number; // 0..1
  segments?: number; // for building projects
  target?: { kind: 'type' | 'upgrade' | 'well' | 'found'; id?: string };
}

/** Always exactly one goal (12.3, design 4.5.2). */
export function goalOf(c: City): Goal {
  if (c.complete) return { key: 'goal.found', target: { kind: 'found' } };
  if (!c.opened && c.nr > 1) return { key: 'goal.opening', target: { kind: 'well' } };
  if (c.stats.buckets === 0 && c.count.carrier === 0) return { key: 'goal.crank', target: { kind: 'well' } };
  if (c.count.carrier === 0) return { key: 'goal.firstCarrier', target: { kind: 'type', id: 'carrier' } };
  if (channelProject(c)) {
    if (c.count.cart === 0 && c.count.carrier < 10) {
      return {
        key: 'goal.tenCarriers',
        vars: { n: c.count.carrier },
        progress: c.count.carrier / 10,
        target: { kind: 'type', id: 'carrier' },
      };
    }
    if (!typeVisible(c, TYPES.find((t) => t.id === 'channel')!) && c.count.cart === 0) {
      return { key: 'goal.cart', target: { kind: 'type', id: 'cart' } };
    }
    return {
      key: 'goal.greatChannel',
      vars: { n: c.sections, of: EV.greatChannelSections },
      progress: c.sections / EV.greatChannelSections,
      segments: EV.greatChannelSections,
      target: { kind: 'type', id: 'channel' },
    };
  }
  const rule = landRule(c);
  if (rule && rule.active && rule.key !== 'oasis') {
    return { key: `goal.land.${rule.key}`, target: { kind: 'type' } };
  }
  if (c.count.pipe === 0) return { key: 'goal.pipe', target: { kind: 'type', id: 'pipe' } };
  if (c.count.aqueduct === 0) return { key: 'goal.aqueduct', target: { kind: 'type', id: 'aqueduct' } };
  // phase 5: what is still missing
  const missing: string[] = [];
  for (const t of TYPES) if (c.count[t.id] === 0) missing.push(`build.${t.id}.name`);
  for (const u of UPGRADES) if (u.kind !== 'final' && !has(c, u.id)) missing.push(`upgrade.${u.id}.name`);
  if (missing.length) {
    const total = TYPES.length + UPGRADES.length - 1;
    return {
      key: 'goal.missing',
      vars: { list: missing.slice(0, 2).join('|'), more: Math.max(0, missing.length - 2) },
      progress: 1 - missing.length / total,
    };
  }
  return { key: 'goal.treatment', target: { kind: 'upgrade', id: 'treatment' } };
}

// ---------------------------------------------------------------------------------------------
// Read-only helpers for the "Blatt" UI (plan v2 c.1 to c.3). They never change the city.
// ---------------------------------------------------------------------------------------------

/** Families living in the town: houses, alleys, markets, baths, new towns (plan v2 a.4). */
export function families(c: City): number {
  return c.count.house + 4 * c.count.alley + 12 * c.count.market + 40 * c.count.bath + 150 * c.count.newtown;
}

export interface Goals {
  /** Town goal: cartouche line 1 with five chapter marks; progress = (phase − 1 + chapter) / 5. */
  town: Goal & { chapter: number };
  /** Chapter goal: line under the cartouche with a 10-field scale. */
  chapter: Goal & { chapter: number };
  /** "Next: …" line, only in phase 1 to 2 or after 30 s without a purchase. */
  now: Goal | null;
}

const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);

/** Two-part scale (plan v2 c.2, N4): fields 1 to 5 make the type visible, 6 to 10 save for it. */
function twoPart(c: City, id: TypeId): number {
  const ty = TYPES.find((t) => t.id === id)!;
  const thr = typeThreshold(c, ty);
  if (thr > 0 && c.life < thr) return 0.5 * clamp01(c.life / thr);
  return 0.5 + 0.5 * clamp01(c.coins / Math.max(1e-9, typeCost(c, id)));
}

function chapterGoal(c: City): Goal {
  if (c.complete) return { key: 'goal.found', progress: 1, target: { kind: 'found' } };
  const g = goalOf(c);
  const ph = phaseOf(c);
  if (ph === 1) return { key: 'goal.ch1', progress: twoPart(c, 'carrier'), target: { kind: 'type', id: 'carrier' } };
  if (ph === 2) {
    if (g.key === 'goal.tenCarriers') return { key: 'goal.ch2', vars: { n: c.count.carrier }, progress: clamp01(c.count.carrier / 10), target: g.target };
    if (g.key === 'goal.cart') return { key: 'goal.ch2cart', progress: clamp01(c.coins / Math.max(1e-9, typeCost(c, 'cart'))), target: g.target };
    return { key: 'goal.ch2channel', vars: { n: c.sections }, progress: clamp01(c.sections / EV.greatChannelSections), segments: EV.greatChannelSections, target: { kind: 'type', id: 'channel' } };
  }
  if (ph === 3) return { key: 'goal.ch3', progress: twoPart(c, 'pipe'), target: { kind: 'type', id: 'pipe' } };
  if (ph === 4) return { key: 'goal.ch4', progress: twoPart(c, 'aqueduct'), target: { kind: 'type', id: 'aqueduct' } };
  if (g.key === 'goal.treatment') {
    return { key: 'goal.ch5treatment', progress: clamp01(c.coins / Math.max(1e-9, upgradeCost(c, 'treatment'))), target: g.target };
  }
  const total = TYPES.length + UPGRADES.length - 1;
  let missing = 0;
  for (const t of TYPES) if (c.count[t.id] === 0) missing++;
  for (const u of UPGRADES) if (u.kind !== 'final' && !has(c, u.id)) missing++;
  return { key: 'goal.ch5', vars: { n: total - missing, m: total }, progress: clamp01(1 - missing / total) };
}

function nowGoal(c: City): Goal | null {
  if (c.complete) return null;
  if (c.stats.buckets === 0 && c.count.carrier === 0) return { key: 'goal.now.crank', target: { kind: 'well' } };
  const rule = landRule(c);
  if (rule && rule.active && rule.key !== 'oasis') return { key: `goal.land.${rule.key}` };
  if (!has(c, 'bucket') && c.count.carrier === 0) return { key: 'goal.now.bucket', target: { kind: 'upgrade', id: 'bucket' } };
  if (!has(c, 'yoke') && c.count.carrier === 0) return { key: 'goal.now.yoke', target: { kind: 'upgrade', id: 'yoke' } };
  const b = bestBuy(c);
  if (!b) return null;
  if (b.kind === 'upgrade' && !b.ready) {
    const s = Math.max(0, Math.ceil((b.cost - c.coins) / Math.max(income(c), 1e-9)));
    return { key: 'goal.now.saving', vars: { id: b.id, s }, target: { kind: 'upgrade', id: b.id } };
  }
  return { key: 'goal.now.next', vars: { id: b.id, kind: b.kind }, target: { kind: b.kind, id: b.id } };
}

/** The three goal levels for the UI (plan v2 c.3). Reads only. */
export function goalsOf(c: City, idleSeconds: number): Goals {
  const ph = phaseOf(c);
  const chapter = { ...chapterGoal(c), chapter: ph };
  const done = c.complete ? 5 : ph - 1 + clamp01(chapter.progress ?? 0);
  const fam = families(c);
  const stayed = c.nr === 1 && c.count.house <= 3 && fam <= 3 && (c.bought.house ?? 0) === 0;
  const town = {
    key: c.nr === 1 ? 'goal.town' : `goal.town.${c.nr >= 7 ? 'league' : c.land}`,
    vars: { n: fam, stayed: stayed ? 1 : 0 },
    progress: clamp01(done / 5),
    chapter: ph,
  };
  const now = ph <= 2 || idleSeconds >= 30 ? nowGoal(c) : null;
  return { town, chapter, now };
}

/**
 * The scale never runs backwards inside one chapter (plan v2 N4): the shown value is the highest
 * value seen for the same chapter key. Pure: returns the new memory.
 */
export function ratchet(prev: { key: string; p: number } | null, g: Goal): { key: string; p: number } {
  const p = clamp01(g.progress ?? 0);
  if (prev && prev.key === g.key) return { key: g.key, p: Math.max(prev.p, p) };
  return { key: g.key, p };
}
