// Saving (design 8.5): every 10 s, on hide and pagehide, after big moments and founding.
// Quota and blocked storage are reported once; the game keeps running. One tab plays (Web Locks).
import type { Game } from '../core/state';
import { browserStore, write, type KV } from '../save/storage';

export class Persist {
  kv: KV | null = browserStore();
  stopped = false;
  private warned = false;
  /** Time of the last successful write (ms), for "Saved 12 s ago". */
  lastOk: number | null = null;
  onProblem: (kind: 'quota' | 'blocked') => void = () => undefined;

  constructor(private game: () => Game) {}

  save(): boolean {
    if (this.stopped) return false;
    const r = write(this.kv, this.game());
    if (r !== 'ok' && !this.warned) {
      this.warned = true;
      this.onProblem(r);
    }
    if (r === 'ok') { this.warned = false; this.lastOk = Date.now(); }
    return r === 'ok';
  }

  start() {
    window.setInterval(() => this.save(), 10_000);
  }
}

type LockManager = { request: (name: string, opts: object, cb: (lock: unknown) => Promise<unknown> | void) => Promise<unknown> };

function locks(): LockManager | null {
  return (navigator as unknown as { locks?: LockManager }).locks ?? null;
}

/** Try to become the playing tab. onLost runs when another tab takes over. */
export function acquireLock(onLost: () => void): Promise<boolean> {
  const l = locks();
  if (!l) return Promise.resolve(true);
  return new Promise((resolve) => {
    l.request('waterbearer', { ifAvailable: true }, (lock) => {
      if (!lock) { resolve(false); return; }
      resolve(true);
      return new Promise(() => undefined);
    }).catch(() => onLost());
  });
}

/** "Play here": take the lock from the other tab, then reload to read its latest save. */
export function stealLock(): Promise<void> {
  const l = locks();
  if (!l) return Promise.resolve();
  return new Promise((resolve) => {
    l.request('waterbearer', { steal: true }, () => {
      resolve();
      return new Promise(() => undefined);
    }).catch(() => undefined);
  });
}
