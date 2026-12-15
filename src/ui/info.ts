// Info for a building (4.5.4): cost per L/s, time until affordable, next milestone.
// Opens on hover (mouse), long press (touch, never buys) or a tap on the icon.
import { GIFTS, MILESTONES, TYPE, type TypeId } from '../core/config';
import { income, laneMult, nextCost } from '../core/economy';
import { milestoneMult } from '../core/config';
import type { City } from '../core/state';
import { inTime, num, rate, t } from '../i18n';
import { h, setVar } from './dom';

let box: HTMLElement | null = null;
let ownerId: string | null = null;

export function infoLines(c: City, id: TypeId): string[] {
  const ty = TYPE[id];
  const n = c.count[id];
  const per = ty.rate * milestoneMult(n + 1) * laneMult(c, ty.lane);
  const cost = nextCost(c, id);
  const lines: string[] = [];
  lines.push(t('ui.perPiece', { n: rate(per) }));
  if (per >= 10000) lines.push(t('ui.m3', { n: rate(per / 1000) }));
  lines.push(t('ui.costPerL', { n: num(cost / Math.max(per, 1e-9)) }));
  const inc = income(c);
  lines.push(c.coins >= cost ? t('ui.affordableNow') : t('ui.affordableIn', { t: inTime((cost - c.coins) / Math.max(inc, 1e-9)) }));
  const next = MILESTONES.find((m) => m > n);
  if (next === undefined) lines.push(t('ui.allMilestones'));
  else lines.push(t(next <= 100 ? 'ui.nextMilestone' : 'ui.nextMilestoneSmall', { n: next }));
  const g = GIFTS[id];
  if (g && n < 10) lines.push(t('ui.gift', { name: t(`build.${g}.name`) }));
  return lines;
}

export function showInfo(anchor: HTMLElement, key: string, title: string, lines: string[]) {
  hideInfo();
  ownerId = key;
  box = h('div', { class: 'info', role: 'tooltip', id: 'info-box' }, h('b', { text: title }), ...lines.map((l) => h('span', { text: l })));
  document.body.append(box);
  const r = anchor.getBoundingClientRect();
  const w = 260;
  let x = r.left - w - 10;
  if (x < 8) x = Math.min(window.innerWidth - w - 8, r.left);
  let y = r.top;
  const bh = box.getBoundingClientRect().height;
  if (x === r.left || x === window.innerWidth - w - 8) y = r.top - bh - 8;
  if (y < 8) y = r.bottom + 8;
  if (y + bh > window.innerHeight - 8) y = window.innerHeight - bh - 8;
  setVar(box, '--x', `${Math.round(x)}px`);
  setVar(box, '--y', `${Math.round(y)}px`);
  anchor.setAttribute('aria-describedby', 'info-box');
}

export function hideInfo() {
  if (box) box.remove();
  document.querySelectorAll('[aria-describedby="info-box"]').forEach((e) => e.removeAttribute('aria-describedby'));
  box = null;
  ownerId = null;
}

export function infoOpenFor(): string | null {
  return ownerId;
}
