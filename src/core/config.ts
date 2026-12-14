// All numbers of the economy, from 01-gameplay.md (Fassung 3.1).
// Changing a number here changes the game. Keep in step with tools/sim/*.py.

export type Lane = 'S' | 'C' | 'T';
export const LANES: Lane[] = ['S', 'C', 'T'];

export type TypeId =
  | 'well' | 'wheel' | 'spring' | 'pump' | 'dam'
  | 'carrier' | 'cart' | 'channel' | 'pipe' | 'aqueduct'
  | 'house' | 'alley' | 'market' | 'bath' | 'newtown';

export interface BuildingType {
  id: TypeId;
  lane: Lane;
  tier: number; // 1..5
  rate: number; // L/s per piece
  cost: number; // base cost
  visibleAt: number; // lifetime coins (times city factor)
}

export const TYPES: BuildingType[] = [
  { id: 'well', lane: 'S', tier: 1, rate: 4, cost: 26, visibleAt: 0 },
  { id: 'wheel', lane: 'S', tier: 2, rate: 32, cost: 640, visibleAt: 300 },
  { id: 'spring', lane: 'S', tier: 3, rate: 250, cost: 9500, visibleAt: 4000 },
  { id: 'pump', lane: 'S', tier: 4, rate: 2000, cost: 220000, visibleAt: 80000 },
  { id: 'dam', lane: 'S', tier: 5, rate: 16000, cost: 4.8e6, visibleAt: 1.6e6 },
  { id: 'carrier', lane: 'C', tier: 1, rate: 2, cost: 13, visibleAt: 40 },
  { id: 'cart', lane: 'C', tier: 2, rate: 16, cost: 320, visibleAt: 300 },
  { id: 'channel', lane: 'C', tier: 3, rate: 125, cost: 4800, visibleAt: 4000 },
  { id: 'pipe', lane: 'C', tier: 4, rate: 1000, cost: 110000, visibleAt: 80000 },
  { id: 'aqueduct', lane: 'C', tier: 5, rate: 8000, cost: 2.4e6, visibleAt: 1.6e6 },
  { id: 'house', lane: 'T', tier: 1, rate: 3, cost: 20, visibleAt: 0 },
  { id: 'alley', lane: 'T', tier: 2, rate: 24, cost: 480, visibleAt: 300 },
  { id: 'market', lane: 'T', tier: 3, rate: 190, cost: 7000, visibleAt: 4000 },
  { id: 'bath', lane: 'T', tier: 4, rate: 1500, cost: 160000, visibleAt: 80000 },
  { id: 'newtown', lane: 'T', tier: 5, rate: 12000, cost: 3.6e6, visibleAt: 1.6e6 },
];

export const TYPE: Record<TypeId, BuildingType> = Object.fromEntries(
  TYPES.map((t) => [t.id, t]),
) as Record<TypeId, BuildingType>;

export const START_COUNT: Partial<Record<TypeId, number>> = { well: 1, house: 3 };

/** Gift at the 10th piece: first piece of tier 2 in the same lane (7.2). */
export const GIFTS: Partial<Record<TypeId, TypeId>> = { carrier: 'cart', house: 'alley', well: 'wheel' };

export type UpgradeKind = 'hand' | 'auto' | 'price' | 'cistern' | 'lane' | 'repair' | 'final';

export type UpgradeId =
  | 'bucket' | 'yoke' | 'foremanC' | 'sandFilter' | 'cistern1' | 'windlass' | 'pavedPaths'
  | 'foremanS' | 'foremanT' | 'repairCrew' | 'cistern2' | 'gravelFilter' | 'guildSeal'
  | 'limeMortar' | 'townPlan' | 'bookOfSprings' | 'clayPipes' | 'masterBuilder' | 'cistern3'
  | 'waterRights' | 'sewers' | 'treatment';

export interface Upgrade {
  id: UpgradeId;
  cost: number;
  kind: UpgradeKind;
  mult?: number; // hand, price, lane multiplier
  lane?: Lane | 'ALL'; // lane for 'lane' and 'auto'
  hours?: number; // cistern band length
}

export const UPGRADES: Upgrade[] = [
  { id: 'bucket', cost: 5, kind: 'hand', mult: 1.5 },
  { id: 'yoke', cost: 30, kind: 'hand', mult: 2 },
  { id: 'foremanC', cost: 1000, kind: 'auto', lane: 'C' },
  { id: 'sandFilter', cost: 1500, kind: 'price', mult: 1.5 },
  { id: 'cistern1', cost: 2000, kind: 'cistern', hours: 2 },
  { id: 'windlass', cost: 3000, kind: 'lane', lane: 'S', mult: 1.5 },
  { id: 'pavedPaths', cost: 8000, kind: 'lane', lane: 'C', mult: 1.5 },
  { id: 'foremanS', cost: 12000, kind: 'auto', lane: 'S' },
  { id: 'foremanT', cost: 12000, kind: 'auto', lane: 'T' },
  { id: 'repairCrew', cost: 50000, kind: 'repair' },
  { id: 'cistern2', cost: 100000, kind: 'cistern', hours: 4 },
  { id: 'gravelFilter', cost: 150000, kind: 'price', mult: 2 },
  { id: 'guildSeal', cost: 250000, kind: 'price', mult: 1.5 },
  { id: 'limeMortar', cost: 400000, kind: 'lane', lane: 'C', mult: 2 },
  { id: 'townPlan', cost: 600000, kind: 'lane', lane: 'T', mult: 2 },
  { id: 'bookOfSprings', cost: 900000, kind: 'lane', lane: 'S', mult: 2 },
  { id: 'clayPipes', cost: 3e6, kind: 'price', mult: 2 },
  { id: 'masterBuilder', cost: 5e6, kind: 'auto', lane: 'ALL' },
  { id: 'cistern3', cost: 5e6, kind: 'cistern', hours: 6 },
  { id: 'waterRights', cost: 30e6, kind: 'price', mult: 2 },
  { id: 'sewers', cost: 200e6, kind: 'price', mult: 1.5 },
  { id: 'treatment', cost: 400e6, kind: 'final' },
];

export const UPGRADE: Record<UpgradeId, Upgrade> = Object.fromEntries(
  UPGRADES.map((u) => [u.id, u]),
) as Record<UpgradeId, Upgrade>;

export const PRICE0 = 0.1; // coins per litre
export const GROWTH = 1.13;
export const RESERVE = 0.1; // reserve bonus on surplus
export const UPGRADE_VISIBLE = 0.3; // upgrade visible at 30 % of its cost in lifetime coins
export const SAVE_MINUTES = 1; // "Saving for" upgrades up to 1 min income
export const GREEDY_UPGRADE_MINUTES = 3; // non-saving buyer takes upgrades up to 3 min income
export const BUILDER_UPGRADE_MINUTES = 3; // master builder
export const CITY_GROWTH = 1.4;
export const CITY_FACTOR_CAP_AT = 6; // factor stops growing after the oasis

export function milestoneMult(n: number): number {
  let m = 1;
  for (const s of [10, 25, 50, 100]) if (n >= s) m *= 2;
  for (const s of [150, 200, 250, 300]) if (n >= s) m *= 1.5;
  return m;
}
export const MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300];

// Hand work (5.1)
export const BUCKET_L = 10;
export const WALK_S = 1.5; // one way
export const CRANK_S = 1; // hold time to the top
export const SWEET_SPOT = 1.25; // full bucket
export const HALF_BUCKET = 0.5;

// Events (9)
export const EV = {
  thirstMin: 120, thirstMax: 240, thirstVisible: 60, thirstReward: 15,
  leakMin: 90, leakMax: 150, leakMax_n: 3, leakLoss: 0.05, repairCrewDelay: 20,
  cloudMin: 480, cloudMax: 720, cloudVisible: 20, rainSeconds: 60, rainMult: 2,
  inaugurationReward: 30, inaugurationAuto: 60,
  greatChannelSections: 10,
};

// Offline (10.2)
export const OFFLINE = {
  fullSeconds: 600, // first 10 min at full rate when hidden or closed
  band1Hours: 1, band1: 0.6, band1Talent: 0.8, band1Talent100: 1.0,
  band2Until: 12, band2: 0.25,
  band3Until: 24, band3: 0.1,
};

// Prestige (11)
export const KNOWLEDGE_GAIN = [35, 11, 11, 11, 11, 11];
export const KNOWLEDGE_LEAGUE = 3;
export const KNOWLEDGE_PRICE = 0.1; // +10 % price per point, additive

export type TalentId =
  | 'buckets' | 'carriers5' | 'clearWater' | 'repairStart' | 'foremenStart'
  | 'discount' | 'builderStart' | 'halfSight' | 'league' | 'offline100';

export const TALENTS: { at: number; id: TalentId }[] = [
  { at: 10, id: 'buckets' },
  { at: 20, id: 'carriers5' },
  { at: 30, id: 'clearWater' },
  { at: 40, id: 'repairStart' },
  { at: 55, id: 'foremenStart' },
  { at: 65, id: 'discount' },
  { at: 75, id: 'builderStart' },
  { at: 85, id: 'halfSight' },
  { at: 90, id: 'league' },
  { at: 100, id: 'offline100' },
];

export type LandId = 'river' | 'hill' | 'steppe' | 'lagoon' | 'cliff' | 'oasis';
export const LANDS: LandId[] = ['river', 'hill', 'steppe', 'lagoon', 'cliff', 'oasis'];

export const DAY_SECONDS = 12 * 60;
export const NIGHT_SECONDS = 3 * 60;
