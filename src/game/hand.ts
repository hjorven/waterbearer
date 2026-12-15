// Crank and carry (design 4.8): hold the well to fill the ring in 1 s, release in the sweet spot for a
// brim-full bucket, then carry it to a house. Four short taps also fill the ring.
import { CRANK_S } from '../core/config';
import { crankFactor, deliver, type CarryTarget } from '../core/actions';
import type { GameEvent } from '../core/events';
import type { AudioApi } from '../audio/api';
import type { HitTarget, SceneApi } from '../render/api';
import type { Session } from './session';

const TAP_MAX = 0.22; // a press shorter than this is a tap (+1/4 ring)
const TAP_FORGET = 4; // s without input: tapped progress is forgotten

export type HandState = 'idle' | 'crank' | 'holding' | 'carrying';

export class Hand {
  state: HandState = 'idle';
  private pressing = false;
  private pressT = 0;
  private taps = 0;
  private lastInput = 0;
  held: { factor: number; perfect: boolean } | null = null;
  onArrive: (events: GameEvent[], perfect: boolean) => void = () => undefined;

  /** Crank help (plan v2 b, a deliberate small deviation): the first two buckets of the save run up
   *  to the top by themselves after release (fill = 1). */
  help: () => boolean = () => false;

  constructor(private session: Session, private scene: SceneApi, private audio: AudioApi, private sweet: () => boolean) {}

  /** Button "Crank the well" (plan v2 e.10): one press = four taps = a full bucket, finish(1). */
  crankAll(now: number): boolean {
    if (!this.canCrank() || this.pressing) return false;
    this.state = 'crank';
    this.lastInput = now;
    this.audio.crank(true);
    this.audio.crank(false);
    this.finish(1);
    return true;
  }

  canCrank(): boolean {
    return (this.state === 'idle' || this.state === 'crank') && !this.scene.busy();
  }

  press(now: number): boolean {
    if (!this.canCrank() || this.pressing) return false;
    this.state = 'crank';
    this.pressing = true;
    this.pressT = now;
    this.lastInput = now;
    this.audio.crank(true);
    return true;
  }

  release(now: number) {
    if (this.state !== 'crank' || !this.pressing) return;
    this.pressing = false;
    this.lastInput = now;
    this.audio.crank(false);
    const dur = (now - this.pressT) / CRANK_S;
    if (dur < TAP_MAX) {
      this.taps += 0.25;
      if (this.taps >= 0.999) this.finish(1);
      return;
    }
    this.finish(this.help() ? 1 : this.taps + dur);
  }

  /** Keyboard: a short tap on Space fills the bucket like the button "Crank the well" (review 06 N8);
   *  holding Space still plays the sweet-spot crank through release(). Returns true if it was a tap. */
  releaseKey(now: number): boolean {
    if (this.state !== 'crank' || !this.pressing) return false;
    if ((now - this.pressT) / CRANK_S >= TAP_MAX) { this.release(now); return false; }
    this.pressing = false;
    this.lastInput = now;
    this.audio.crank(false);
    this.finish(1);
    return true;
  }

  /** Pointer left or focus lost while holding: treat as release. */
  cancel(now: number) {
    if (this.pressing) this.release(now);
  }

  private finish(fill: number) {
    const r = crankFactor(fill, this.sweet());
    this.held = r;
    this.taps = 0;
    this.state = 'holding';
    if (r.perfect) this.audio.perfect();
  }

  /** 0..1 for the ring (null when not cranking). */
  fill(now: number): number | null {
    if (this.state !== 'crank') return null;
    if (!this.pressing && now - this.lastInput > TAP_FORGET) {
      this.state = 'idle';
      this.taps = 0;
      return null;
    }
    const f = this.taps + (this.pressing ? (now - this.pressT) / CRANK_S : 0);
    return Math.min(1, f);
  }

  sweetFrom(): number {
    return this.sweet() ? 0.75 : 0.88;
  }

  /** Carry the held bucket (or a full one for events) to a target on the stage. */
  carry(target: HitTarget, direct = false): boolean {
    if (this.scene.busy() || this.state === 'carrying') return false;
    if (this.state !== 'holding' && !direct) return false;
    const bucket = this.state === 'holding' && this.held ? this.held : { factor: 1, perfect: false };
    this.held = bucket;
    this.state = 'carrying';
    const ct: CarryTarget = target.kind === 'thirst' ? { kind: 'thirst', id: target.id }
      : target.kind === 'inaug' ? { kind: 'inaug', id: target.id } : { kind: 'house' };
    this.scene.carry(target, () => {
      const ev: GameEvent[] = [];
      deliver(this.session.city, bucket.factor, bucket.perfect, ct, ev);
      this.audio.pour(1);
      this.audio.coinNow();
      this.held = null;
      this.state = 'idle';
      this.session.emit(ev);
      this.onArrive(ev, bucket.perfect);
    });
    return true;
  }

  holding(): boolean {
    return this.state === 'holding';
  }
}
