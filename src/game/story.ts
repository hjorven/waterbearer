// Story beats (plan v2 a.5, a.6) and the queue for texts and moments (a.8).
// Rank: big moment > chapter card > banderole > chronicle. One new line at a time, 1.5 s pause after
// the previous one ended. Lower ranks wait; chronicle lines waiting longer than 30 s are not shown
// (they stay in the book). Each beat once per save (meta.momentsSeen "beat:<id>").
import { TYPE, UPGRADE, type Lane } from '../core/config';
import type { GameEvent } from '../core/events';
import { lanes, typeThreshold, upgradeVisible } from '../core/economy';
import { goalOf, phaseOf } from '../core/phases';
import type { Game } from '../core/state';
import type { FigureId, FigureState, SceneApi } from '../render/api';
import { t, townName } from '../i18n';
import type { Caption } from '../ui/caption';
import { entryText, type Entry } from '../ui/chronicle';

export const GAP_S = 1.5;
export const CHRON_S = 6;
export const CARD_S = 2;
export const BANNER_S = 5;
export const CHRON_MAX_WAIT_S = 30;

type Rank = 0 | 1 | 2 | 3;
interface Item {
  id: string; // beat id or chronicle tag
  rank: Rank;
  dur: number;
  at: number; // enqueue time, s
  deps?: string[];
  /** Banner that only fits its own chapter (review 06 M11): dropped once the town is past this phase. */
  maxPhase?: number;
  beat?: string;
  run(): void;
  /** Big moments end when the scene's moment ends. */
  untilMoment?: boolean;
}

export interface StoryUi {
  caption: Caption;
  say(fig: FigureId, s: string): void;
  title(): void;
  letter(nr: number): void;
  reducedMotion(): boolean;
}

/** Last phase in which a figure's first line still makes sense (review 06 M11). */
const BANNER_UNTIL: Record<string, number> = { oldWoman: 2, child: 2, miller: 3, mason: 3, hillFamily: 4 };

export class Story {
  private q: Item[] = [];
  private cur: Item | null = null;
  private curEnd = 0;
  private freeAt = 0;
  /** Cast of figures in the picture (SceneView.cast). */
  cast: Partial<Record<FigureId, FigureState>> = {};
  opening = false;
  private openT0 = 0;
  private openStep = 0;
  private lastNeck: Lane | null = null;
  private neckSince = 0;
  private riverFrom = -1;
  private wasMoment = false;
  private pendingTitle = false;

  constructor(private game: () => Game, private scene: SceneApi, private ui: StoryUi) {}

  private get g() { return this.game(); }
  private now() { return performance.now() / 1000; }

  seen(id: string) { return this.g.meta.momentsSeen.includes(`beat:${id}`); }
  private mark(id: string) { if (!this.seen(id)) this.g.meta.momentsSeen.push(`beat:${id}`); }
  private queued(id: string) { return this.q.some((x) => x.id === id || x.beat === id) || this.cur?.id === id; }

  private push(it: Omit<Item, 'at'>) {
    if (it.beat && (this.seen(it.beat) || this.queued(it.beat))) return;
    this.q.push({ ...it, at: this.now() });
  }

  // ---------------------------------------------------------------- opening (b.1)
  /** Start of a session. Fresh save: opening shot with two captions. Later towns: the letter. */
  start() {
    const g = this.g;
    const c = g.city;
    this.cast.oldWoman = 'idle';
    if (c.complete) this.riverFrom = -10;
    if (c.nr === 1 && g.meta.towns === 0 && !this.seen('open1') && c.stats.buckets === 0) {
      this.opening = true;
      this.openT0 = this.now();
      this.openStep = 0;
      this.scene.setCamera?.({ kind: 'story', shot: 'opening' });
      this.ui.caption.caption(t('story.open1'), { title: true, initial: true });
      this.mark('open1');
    } else if (c.nr > 1 && !this.seen(`letter@${c.nr}`)) {
      this.mark(`letter@${c.nr}`);
      this.ui.letter(c.nr);
    }
    if (this.seen('child') && c.count.carrier === 0) this.cast.child = 'idle';
  }

  /** First crank (or a tap in the first 0.4 s on the well): the caption field slides away. */
  firstInput() {
    if (!this.opening) return;
    this.opening = false;
    this.mark('open2');
    this.ui.caption.closeCaption(!this.ui.reducedMotion());
    this.scene.setCamera?.({ kind: 'play' });
  }

  private openingFrame() {
    const s = this.now() - this.openT0;
    if (this.openStep === 0 && s >= 1.5) { this.openStep = 1; this.scene.cue?.({ kind: 'crankGlint' }); }
    if (this.openStep === 1 && s >= 3) {
      this.openStep = 2;
      this.cast.oldWoman = 'waiting';
      this.scene.cue?.({ kind: 'doorOpen', house: 0 });
      if (this.opening) this.ui.caption.caption(t('story.open2'), { append: true, title: true });
    }
    if (this.openStep === 2 && s >= 12) {
      this.openStep = 3;
      if (this.g.city.stats.buckets === 0) this.scene.cue?.({ kind: 'jugWobble', house: 0 });
    }
  }

  // ---------------------------------------------------------------- triggers
  /** A chronicle entry (diary) wants the line. */
  chronicle(e: Entry) {
    const tag = e.key;
    if (tag === 'chronicle.gift.alley') return; // replaced by story.giftAlley
    const s = entryText(e);
    this.push({ id: tag, rank: 3, dur: CHRON_S, run: () => this.ui.caption.chronicle(s) });
  }

  private line(beat: string, key: string, vars?: Record<string, string | number>) {
    this.push({ id: beat, beat, rank: 3, dur: CHRON_S, run: () => this.ui.caption.chronicle(t(key, vars)) });
  }

  private banner(beat: string, fig: FigureId, key: string) {
    const maxPhase = BANNER_UNTIL[beat];
    if (maxPhase !== undefined && phaseOf(this.g.city) > maxPhase) { this.mark(beat); return; }
    this.push({ id: `banner:${fig}`, beat, rank: 2, dur: BANNER_S, maxPhase, run: () => { this.cast[fig] = this.cast[fig] === 'waiting' ? 'waiting' : 'arrive'; this.ui.say(fig, t(key)); } });
  }

  /** Tap on a figure: its line again (a.3). */
  figureTapped(fig: FigureId) {
    const key: Partial<Record<FigureId, string>> = { oldWoman: 'banner.oldWoman', child: 'banner.child', miller: 'banner.miller', mason: 'banner.mason', hillFamily: 'banner.hillFamily', townBuilder: 'banner.townBuilder', thirstyFamily: 'banner.thirsty' };
    const k = key[fig];
    if (k) this.ui.say(fig, t(k));
  }

  events(evs: GameEvent[]) {
    const g = this.g;
    const c = g.city;
    for (const e of evs) {
      switch (e.type) {
        case 'bucket':
          if (this.opening) this.firstInput();
          if (c.stats.buckets === 1 && c.nr === 1) { this.cast.oldWoman = 'idle'; this.banner('oldWoman', 'oldWoman', 'banner.oldWoman'); }
          break;
        case 'phase': {
          if (e.phase < 2) break;
          const id = `ch${e.phase}@${c.nr}`;
          const deps = e.phase === 2 ? ['banner:child', 'chronicle.first.carrier'] : e.phase === 3 ? ['firstWater'] : [];
          this.push({
            id, beat: id, rank: 1, dur: CARD_S, deps,
            run: () => this.ui.caption.chapterCard(e.phase, t(`chapter.${e.phase}.name`), t(`chapter.${e.phase}.line`)),
          });
          break;
        }
        case 'first':
          if (e.id === 'carrier') { this.cast.child = 'idle'; }
          break;
        case 'firstWater':
          this.push({ id: 'firstWater', beat: 'firstWater', rank: 0, dur: 6, untilMoment: true, run: () => this.ui.caption.caption(t('story.firstWater'), { initial: true }) });
          break;
        case 'thirst':
          this.cast.thirstyFamily = 'waiting';
          this.banner('thirsty', 'thirstyFamily', 'banner.thirsty');
          break;
        case 'bonus':
          if (e.reason === 'thirst') this.banner('thanks', 'thirstyFamily', 'banner.thanks');
          break;
        case 'thirstMissed':
          delete this.cast.thirstyFamily;
          break;
        case 'bought':
          if (e.gift && e.id === 'alley') this.line('giftAlley', 'story.giftAlley');
          if (e.gift && e.id === 'cart') { this.cast.miller = 'arrive'; this.banner('miller', 'miller', 'banner.miller'); }
          break;
        case 'section':
          if (e.n === 1) { this.cast.mason = 'arrive'; this.banner('mason', 'mason', 'banner.mason'); }
          break;
        case 'leak': this.line('leak', 'story.leak'); break;
        case 'cloud': this.line('cloud', 'story.cloud'); break;
        case 'inaugPending': this.line('inaug', 'story.inaug', { name: t(`build.${e.id}.name`) }); break;
        case 'complete': {
          const land = c.nr >= 7 ? 'league' : c.land;
          const id = `complete@${c.nr}`;
          this.riverFrom = this.now();
          this.push({ id, beat: id, rank: 0, dur: 6, untilMoment: true, run: () => { this.ui.caption.caption(t(`story.end.${land}`, { land: townName(c.nr, c.land) }), { initial: true }); this.pendingTitle = true; } });
          break;
        }
        default: break;
      }
    }
  }

  /** Away for a while: the chronicle line (a.4). */
  away() {
    this.push({ id: 'away', rank: 3, dur: CHRON_S, run: () => this.ui.caption.chronicle(t('story.away')) });
  }

  /** Once per economy second: state triggers. */
  tick() {
    const g = this.g;
    const c = g.city;
    if (c.nr === 1 && c.t >= 120 && !this.seen('spring') && c.stats.buckets > 0) {
      this.push({
        id: 'spring', beat: 'spring', rank: 3, dur: CHRON_S,
        run: () => { this.scene.setCamera?.({ kind: 'story', shot: 'spring', seconds: 3 }); this.ui.caption.chronicle(t('story.spring')); },
      });
    }
    if (c.life >= 30 && c.nr === 1 && !this.cast.child && c.count.carrier === 0) this.cast.child = 'idle';
    if (c.life >= typeThreshold(c, TYPE.carrier)) this.banner('child', 'child', 'banner.child');
    if (phaseOf(c) === 2 && goalOf(c).key === 'goal.greatChannel') this.line('plan', 'story.plan');
    if (c.life >= typeThreshold(c, TYPE.pipe)) { this.cast.hillFamily = this.cast.hillFamily ?? 'arrive'; this.banner('hillFamily', 'hillFamily', 'banner.hillFamily'); }
    if (upgradeVisible(c, UPGRADE.sewers) || c.upgrades.includes('sewers')) { this.cast.townBuilder = this.cast.townBuilder ?? 'arrive'; this.banner('townBuilder', 'townBuilder', 'banner.townBuilder'); }
    if (!c.thirst && this.cast.thirstyFamily === 'waiting') this.cast.thirstyFamily = 'leave';
    // first real bottleneck per lane (after the first carrier, stable for 10 s)
    if (c.count.carrier > 0) {
      const b = lanes(c).bottleneck;
      if (b !== this.lastNeck) { this.lastNeck = b; this.neckSince = c.t; }
      else if (c.t - this.neckSince >= 10) this.line(`neck${b}`, `story.neck.${b}`);
    }
  }

  // ---------------------------------------------------------------- queue
  frame() {
    if (this.opening || this.openStep < 3) this.openingFrame();
    const now = this.now();
    const moment = this.scene.momentPlaying();
    if (this.cur) {
      const ends = this.cur.untilMoment ? (moment || now < this.curEnd) : now < this.curEnd;
      if (!ends) {
        if (this.cur.rank === 0) this.ui.caption.closeCaption(!this.ui.reducedMotion());
        this.cur = null;
        this.freeAt = now + GAP_S;
        if (this.pendingTitle) { this.pendingTitle = false; this.ui.title(); }
      }
    }
    if (this.wasMoment && !moment && !this.cur) this.freeAt = Math.max(this.freeAt, now + GAP_S);
    this.wasMoment = moment;
    // chronicle lines waiting too long fall out of the display; banners of a chapter long past too
    const ph = phaseOf(this.g.city);
    this.q = this.q.filter((x) => {
      if (x.maxPhase !== undefined && ph > x.maxPhase) { if (x.beat) this.mark(x.beat); return false; }
      return x.rank !== 3 || now - x.at <= CHRON_MAX_WAIT_S;
    });
    if (this.cur || now < this.freeAt) return;
    if (this.opening) return;
    // big moments run while the camera ride plays; everything else waits for it
    const ready = this.q.filter((x) => (x.rank === 0 || !moment) && !(x.deps ?? []).some((d) => this.q.some((y) => y !== x && (y.id === d || y.beat === d)) || this.cur?.id === d));
    if (!ready.length) return;
    ready.sort((a, b) => a.rank - b.rank || a.at - b.at);
    const it = ready[0];
    this.q.splice(this.q.indexOf(it), 1);
    if (it.beat) this.mark(it.beat);
    this.cur = it;
    this.curEnd = now + it.dur;
    it.run();
  }

  /** Something waits or plays (tests, reduced chatter). */
  busy() { return !!this.cur || this.q.length > 0; }
  pending() { return this.q.map((x) => x.id); }

  /** River level (plan v2 a.1): 0.12 until the town is complete, then up to 1 over 4 s. */
  riverLevel(): number {
    if (!this.g.city.complete) return 0.12;
    if (this.riverFrom < 0) return 1;
    const k = Math.min(1, (this.now() - this.riverFrom) / 4);
    return 0.12 + 0.88 * k;
  }

  /** Skip a chapter card with one tap from town 2 on (a.5). */
  skipCard() {
    if (this.cur?.rank === 1 && (this.g.meta.towns > 0 || this.g.city.nr > 1)) {
      this.ui.caption.skipCard();
      this.curEnd = 0;
    }
  }
}
