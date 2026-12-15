// Game event -> sound mapping (design 6.2, 01-gameplay 12.1). Direct feedback: played immediately.
import { TYPE, type Lane } from '../core/config';
import type { GameEvent } from '../core/events';
import { LANE_BASE, scaleFreq } from './quantize';
import { bell, chord, hammering, hissClick, jugKnock, stoneKnock, woodKnock } from './voices';
import { drip, pourOut } from './water';
import { festival, firstWater, rush } from './moments';

/** Coin bell level per lane register (low notes need a little more). */
export const BELL_GAIN: Record<Lane, number> = { S: 0.34, C: 0.28, T: 0.22 };

export function playEvent(c: BaseAudioContext, out: AudioNode, t: number, e: GameEvent, lane?: Lane): void {
  switch (e.type) {
    case 'bought':
    case 'foremanBought': {
      const ty = TYPE[e.id];
      const g = e.type === 'foremanBought' ? 0.6 : 1;
      const pitch = 1.1 - ty.tier * 0.05;
      if (e.id === 'house') hammering(c, out, t, 0.3 * g);
      else if ((lane ?? ty.lane) === 'T' || ty.tier >= 3) stoneKnock(c, out, t, 0.6 * g, pitch);
      else woodKnock(c, out, t, 0.55 * g, pitch);
      break;
    }
    case 'first': {
      const l = TYPE[e.id].lane;
      bell(c, out, t + 0.12, scaleFreq(LANE_BASE[l], 4), BELL_GAIN[l] * 0.6, 0.35);
      break;
    }
    case 'milestone': {
      const b = LANE_BASE[TYPE[e.id].lane];
      chord(c, out, t, [0, 2, 3].map((d) => scaleFreq(b, d)), 0.42, 0.6);
      break;
    }
    case 'upgrade': {
      const g = e.by === 'builder' ? 0.6 : 1;
      woodKnock(c, out, t, 0.45 * g, 1.05);
      bell(c, out, t + 0.07, scaleFreq(LANE_BASE.T, 3), 0.18 * g, 0.3);
      break;
    }
    case 'section':
      stoneKnock(c, out, t, 0.55, 0.95);
      break;
    case 'phase':
      chord(c, out, t, [0, 3, 5].map((d) => scaleFreq(LANE_BASE.C, d)), 0.3, 1.2);
      break;
    case 'firstWater':
      firstWater(c, out, t, 0.5);
      break;
    case 'complete':
      festival(c, out, t, 0.42);
      break;
    case 'thirst':
      jugKnock(c, out, t, 0.28);
      break;
    case 'thirstMissed':
      jugKnock(c, out, t, 0.16);
      break;
    case 'leak':
      drip(c, out, t, 0.14);
      break;
    case 'leakFixed':
      hissClick(c, out, t, e.auto ? 0.2 : 0.35);
      break;
    case 'inaugurated':
      if (e.byHand) chord(c, out, t, [0, 2, 3].map((d) => scaleFreq(LANE_BASE.T, d)), 0.3, 0.45);
      else bell(c, out, t, scaleFreq(LANE_BASE.T, 2), 0.18, 0.3);
      break;
    case 'bonus':
      for (let i = 0; i < 4; i++) bell(c, out, t + i * 0.07, scaleFreq(LANE_BASE.T, i * 2), 0.2, 0.28);
      break;
    case 'bucket':
      pourOut(c, out, t, 0.3);
      break;
    case 'opened':
      rush(c, out, t, 0.35);
      break;
    case 'rain':
    case 'cloud':
    case 'inaugPending':
      break;
  }
}
