// Purchase lock (plan v2 e.8): for 1.5 s after every purchase nothing moves under the finger.
// No plate, ledger entry, site or sign changes place or order; new things appear afterwards;
// the camera does not follow by itself (SceneApi.holdCamera, when the renderer has it).
import type { SceneApi } from '../render/api';

export const LOCK_S = 1.5;

export class BuyLock {
  private until = 0;
  private listeners: (() => void)[] = [];
  constructor(private scene: SceneApi) {}

  /** Call right after a purchase (successful or not: the tap happened at this place). */
  bought() {
    this.until = performance.now() + LOCK_S * 1000;
    this.scene.holdCamera?.(LOCK_S);
    window.setTimeout(() => { if (!this.active()) for (const l of this.listeners) l(); }, LOCK_S * 1000 + 20);
  }

  active(): boolean {
    return performance.now() < this.until;
  }

  /** Runs when a lock ends (to apply what waited). */
  onRelease(l: () => void) {
    this.listeners.push(l);
  }
}
