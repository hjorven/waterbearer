import { EV, TYPES, UPGRADES } from './config';
import { channelProject, has, landRule, typeVisible } from './economy';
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
