import type { TypeId, UpgradeId } from './config';

export type GameEvent =
  | { type: 'bought'; id: TypeId; n: number; gift?: boolean }
  | { type: 'first'; id: TypeId }
  | { type: 'milestone'; id: TypeId; n: number }
  | { type: 'upgrade'; id: UpgradeId; by: 'player' | 'builder' }
  | { type: 'section'; n: number }
  | { type: 'phase'; phase: number }
  | { type: 'firstWater' }
  | { type: 'complete' }
  | { type: 'thirst'; house: number }
  | { type: 'thirstMissed' }
  | { type: 'leak'; slot: number }
  | { type: 'leakFixed'; auto: boolean }
  | { type: 'cloud' }
  | { type: 'rain' }
  | { type: 'inaugPending'; id: TypeId }
  | { type: 'inaugurated'; id: TypeId; byHand: boolean }
  | { type: 'bonus'; coins: number; reason: 'thirst' | 'inaug' }
  | { type: 'bucket'; litres: number; perfect: boolean }
  | { type: 'opened' }
  | { type: 'foremanBought'; id: TypeId; n: number };

export type Sink = GameEvent[];
