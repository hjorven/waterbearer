// Every purchase path of the UI (plan v2 e.8 Grundsatz): sites, plates, ledger, keys and the jug call
// exactly one of Session.buyType / buyUpgrade / pressJug, so the cistern rule (spentByPlayer) holds.
// Nothing here takes coins itself or calls buyN/buyOne. Feedback: stamp, sound, haptic, purchase lock.
import type { TypeId, UpgradeId } from '../core/config';
import type { AudioApi } from '../audio/api';
import type { Qty, Session } from '../game/session';
import { t } from '../i18n';
import { h } from './dom';
import type { BuyLock } from './lock';
import type { Offer } from './offers';

export type BuyFrom = 'site' | 'plate' | 'ledger' | 'key' | 'jug' | 'sheet';

export class Shop {
  qty: Qty = 1;
  private qtyListeners: (() => void)[] = [];
  private boughtListeners: ((key: string, from: BuyFrom) => void)[] = [];

  constructor(private session: Session, private audio: AudioApi, readonly lock: BuyLock) {}

  setQty(q: Qty) {
    this.qty = q;
    for (const l of this.qtyListeners) l();
  }

  nextQty() {
    this.setQty(this.qty === 1 ? 10 : this.qty === 10 ? 'max' : 1);
  }

  onQty(l: () => void) { this.qtyListeners.push(l); }
  onBought(l: (key: string, from: BuyFrom) => void) { this.boughtListeners.push(l); }

  /** Buy an offer with the chosen amount (great channel: one section; upgrades: one). */
  buy(o: Offer, from: BuyFrom, el: HTMLElement | null, qty: Qty = this.qty): boolean {
    if (o.preview) { this.nope(el); return false; }
    const s = this.session;
    let ok: boolean;
    if (o.kind === 'upgrade') ok = s.buyUpgrade(o.id as UpgradeId);
    else if (o.section !== null) ok = s.buyType('channel', 1);
    else ok = s.buyType(o.id as TypeId, qty);
    this.after(ok, o.key, from, el);
    return ok;
  }

  /** The jug: pressBestBuy, unchanged. Never buys by itself, only on this press. */
  jug(): 'bought' | 'saving' | 'none' {
    return this.session.pressJug();
  }

  after(ok: boolean, key: string, from: BuyFrom, el: HTMLElement | null) {
    this.lock.bought();
    if (ok) {
      this.audio.ui('click');
      if (typeof navigator.vibrate === 'function') { try { navigator.vibrate(12); } catch { /* not allowed */ } }
      if (el) stamp(el);
      for (const l of this.boughtListeners) l(key, from);
    } else {
      this.nope(el);
    }
  }

  nope(el: HTMLElement | null) {
    this.audio.ui('wobble');
    if (!el) return;
    el.classList.remove('nope');
    void el.offsetWidth;
    el.classList.add('nope');
  }
}

/** Stamp "Built" on a plate, entry or sign: 2 frames from 135 % to 100 %, the plate 2 px down. */
export function stamp(el: HTMLElement) {
  el.querySelector(':scope > .stamp')?.remove();
  const s = h('span', { class: 'stamp', 'aria-hidden': 'true', text: t('ui.built') });
  el.append(s);
  el.classList.add('pressed');
  window.setTimeout(() => el.classList.remove('pressed'), 90);
  window.setTimeout(() => s.remove(), 1500);
}
