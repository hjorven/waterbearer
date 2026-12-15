import {
  LANDS, START_COUNT, TALENTS, TYPES,
  type LandId, type Lane, type TalentId, type TypeId, type UpgradeId,
} from './config';

export interface Leak { id: number; t0: number; slot: number }
export interface Thirst { id: number; house: number; until: number }
export interface Cloud { id: number; until: number; x: number }
export interface Inauguration { id: number; type: TypeId; since: number }

/** One town. Reset on founding. */
export interface City {
  nr: number; // 1-based town number
  land: LandId;
  knowledge: number; // engineering knowledge when the town was founded
  factor: number;
  seed: number;
  rng: number;
  t: number; // seconds of play in this town (visible + hidden ticks)
  coins: number;
  life: number; // lifetime coins in this town
  count: Record<TypeId, number>;
  bought: Record<TypeId, number>;
  upgrades: UpgradeId[];
  firstBuilt: Partial<Record<TypeId, number>>;
  sections: number; // the great channel, 0..10 (only before the first channel)
  handQueue: number[]; // litres per coming second from hand carrying
  leaks: Leak[];
  nextLeak: number | null;
  nextCloud: number | null;
  nextThirst: number | null;
  thirst: Thirst | null;
  cloud: Cloud | null;
  rainUntil: number;
  inaug: Inauguration[];
  opened: boolean; // first bucket of the town carried (bucket opening)
  saveDismissed: UpgradeId[]; // player pressed x on "Saving for"
  cistern: number; // offline yield the foremen leave alone
  complete: boolean;
  completedAt: number | null;
  nextId: number;
  stats: { buckets: number; perfect: number; thirsty: number; leaksFixed: number; clouds: number; leaksAuto: number };
}

export interface Settings {
  lang: 'en' | 'de' | null;
  sfx: number; // 0..1
  ambience: number;
  muted: boolean;
  motion: 'system' | 'normal' | 'reduced';
  water: number; // palette index
  alwaysDay: boolean;
  largeText: boolean;
  clearSurfaces: boolean;
  numberFormat: 'short' | 'full';
  foremen: Record<Lane, boolean>;
  builder: boolean;
  largeSweetSpot: boolean;
  fewerEffects: boolean;
  fps: 30 | 60;
  singleKeys: boolean;
  drawer: 'small' | 'medium' | 'large' | null;
}

export interface Meta {
  knowledge: number;
  towns: number; // towns completed and founded
  chronicle: { day: number; town: number; key: string; vars?: Record<string, string | number> }[];
  achievements: string[];
  hints: Record<string, number>;
  totalSeconds: number;
  league: number; // towns in the league
  backupHintAt: number | null;
  momentsSeen: string[];
  /** Big moments queued or playing, so a reload plays them again (save v2). */
  momentsPending: { kind: 'phase' | 'firstWater' | 'complete'; data: number }[];
}

export interface Game {
  v: number;
  savedAt: number;
  hiddenAt: number | null;
  city: City;
  meta: Meta;
  settings: Settings;
  debug?: boolean;
}

export const SAVE_VERSION = 2;

export function talentsFor(knowledge: number): Set<TalentId> {
  return new Set(TALENTS.filter((t) => knowledge >= t.at).map((t) => t.id));
}

export function cityFactor(nr: number): number {
  return Math.pow(1.4, Math.min(nr, 6) - 1);
}

export function landFor(nr: number): LandId {
  return LANDS[(nr - 1) % 6];
}

export function newCity(nr: number, knowledge: number, seed: number): City {
  const count = {} as Record<TypeId, number>;
  const bought = {} as Record<TypeId, number>;
  for (const t of TYPES) {
    count[t.id] = START_COUNT[t.id] ?? 0;
    bought[t.id] = 0;
  }
  const tal = talentsFor(knowledge);
  const upgrades: UpgradeId[] = [];
  if (tal.has('buckets')) upgrades.push('bucket', 'yoke');
  if (tal.has('repairStart')) upgrades.push('repairCrew');
  if (tal.has('foremenStart')) upgrades.push('foremanC', 'foremanS', 'foremanT');
  if (tal.has('builderStart')) upgrades.push('masterBuilder');
  return {
    nr,
    land: landFor(nr),
    knowledge,
    factor: cityFactor(nr),
    seed,
    rng: seed | 0,
    t: 0,
    coins: 0,
    life: 0,
    count,
    bought,
    upgrades,
    firstBuilt: { well: 0, house: 0 },
    sections: 0,
    handQueue: [],
    leaks: [],
    nextLeak: null,
    nextCloud: null,
    nextThirst: null,
    thirst: null,
    cloud: null,
    rainUntil: -1,
    inaug: [],
    opened: nr === 1,
    saveDismissed: [],
    cistern: 0,
    complete: false,
    completedAt: null,
    nextId: 1,
    stats: { buckets: 0, perfect: 0, thirsty: 0, leaksFixed: 0, clouds: 0, leaksAuto: 0 },
  };
}

export function defaultSettings(): Settings {
  return {
    lang: null,
    sfx: 0.5,
    ambience: 0.3,
    muted: false,
    motion: 'system',
    water: 0,
    alwaysDay: false,
    largeText: false,
    clearSurfaces: false,
    numberFormat: 'short',
    foremen: { S: true, C: true, T: true },
    builder: true,
    largeSweetSpot: false,
    fewerEffects: false,
    fps: 60,
    singleKeys: true,
    drawer: null,
  };
}

export function newGame(seed = (Math.random() * 2 ** 31) | 0): Game {
  return {
    v: SAVE_VERSION,
    savedAt: Date.now(),
    hiddenAt: null,
    city: newCity(1, 0, seed),
    meta: {
      knowledge: 0,
      towns: 0,
      chronicle: [],
      achievements: [],
      hints: {},
      totalSeconds: 0,
      league: 0,
      backupHintAt: null,
      momentsSeen: [],
      momentsPending: [],
    },
    settings: defaultSettings(),
  };
}
