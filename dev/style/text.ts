// Strings of the style sample (EN + DE). The real game moves these into src/i18n/*.json.
export type Lang = 'en' | 'de';

const EN = {
  title: 'Waterbearer',
  subtitle: 'From bucket to aqueduct',
  land: 'The River Valley',
  day: 'Day',
  open1: 'The summer the river left, most families left with it.',
  open2: 'One well still holds water.',
  townGoal: '{n} of {of} families are home',
  townGoalShort: 'Families home',
  chapter: 'The great channel',
  chapterP3: 'Arches and channels',
  chapterGoal: 'Lift water to the upper town',
  ofSections: '{n} of {of}',
  chronicle: 'For the first time, water runs across the arches.',
  thirstSay: 'Our jug is empty.',
  legendA: 'A thirsty house. Tap it, carry a bucket.',
  legendB: 'A storm cloud. Tap it for a minute of rain.',
  perSec: '/s',
  plate: 'Tab.',
  best: 'Best buy',
  saving: 'Saving',
  savingFor: 'Saving for',
  savingLeft: 'Saving · {s} s left. Tap a plate to build anyway.',
  built: 'Built',
  in: 'in {s}',
  menu: 'Menu',
  sound: 'Sound',
  ledger: 'The ledger',
  ledgerSub: 'of the water master',
  owned: 'owned',
  lanes: { S: 'Source', C: 'Channel', T: 'Town' },
  laneNote: { S: 'Wells, wheels, springs', C: 'Carriers, carts, arches', T: 'Houses and quarters' },
  bottleneck: 'bottleneck',
  workshop: 'Workshop',
  buyN: ['×1', '×10', 'Max'],
  names: {
    well: 'Well', wheel: 'Water wheel', spring: 'Spring house', pump: 'Pumping station',
    carrier: 'Water carrier', cart: 'Donkey cart', channel: 'Arched channel', pipe: 'Pressure pipe',
    house: 'House', alley: 'Alley', market: 'Market quarter', bath: 'Bathhouse',
    dam: 'Dam', aqueduct: 'Double aqueduct', newtown: 'New town', foremanS: 'Foreman · Source', foremanT: 'Foreman · Town', repairCrew: 'Repair crew',
  } as Record<string, string>,
  shorts: {
    well: 'Well', wheel: 'Wheel', spring: 'Spring', pump: 'Pump', carrier: 'Carrier', cart: 'Cart', channel: 'Arches',
    pipe: 'Pipe', house: 'House', alley: 'Alley', market: 'Market', bath: 'Bath', dam: 'Dam', aqueduct: 'Aqueduct', newtown: 'New town', foremanS: 'Foreman S',
  } as Record<string, string>,
  site: '{name}, costs {c}, plus {g} per second. Build.',
  hint: 'Hold the well',
  skip: 'Tap to skip',
};

const DE: typeof EN = {
  title: 'Waterbearer',
  subtitle: 'Vom Eimer zum Aquädukt',
  land: 'Das Flusstal',
  day: 'Tag',
  open1: 'Im Sommer, als der Fluss ging, gingen die meisten Familien mit.',
  open2: 'Ein Brunnen gibt noch Wasser.',
  townGoal: '{n} von {of} Familien sind zurück',
  townGoalShort: 'Familien zurück',
  chapter: 'Die große Rinne',
  chapterP3: 'Rinnen und Bögen',
  chapterGoal: 'Wasser hinauf in die Oberstadt',
  ofSections: '{n} von {of}',
  chronicle: 'Zum ersten Mal läuft Wasser über die Bögen.',
  thirstSay: 'Unser Krug ist leer.',
  legendA: 'Ein durstiges Haus. Antippen, Eimer hintragen.',
  legendB: 'Eine Gewitterwolke. Antippen für eine Minute Regen.',
  perSec: '/s',
  plate: 'Taf.',
  best: 'Bester Kauf',
  saving: 'Spart',
  savingFor: 'Spart auf',
  savingLeft: 'Spart · noch {s} s. Tafel antippen baut trotzdem.',
  built: 'Gebaut',
  in: 'in {s}',
  menu: 'Menü',
  sound: 'Ton',
  ledger: 'Das Kontobuch',
  ledgerSub: 'des Wassermeisters',
  owned: 'Stück',
  lanes: { S: 'Förderung', C: 'Leitung', T: 'Stadt' },
  laneNote: { S: 'Brunnen, Räder, Quellen', C: 'Träger, Karren, Bögen', T: 'Häuser und Viertel' },
  bottleneck: 'Engpass',
  workshop: 'Werkstatt',
  buyN: ['×1', '×10', 'Max'],
  names: {
    well: 'Brunnen', wheel: 'Schöpfrad', spring: 'Quellfassung', pump: 'Pumpwerk',
    carrier: 'Wasserträger', cart: 'Eselkarren', channel: 'Rinne auf Bögen', pipe: 'Druckrohr',
    house: 'Haus', alley: 'Gasse', market: 'Marktviertel', bath: 'Badehaus',
    dam: 'Talsperre', aqueduct: 'Doppelaquädukt', newtown: 'Neustadt', foremanS: 'Vorarbeiter · Förderung', foremanT: 'Vorarbeiter · Stadt', repairCrew: 'Wartungstrupp',
  },
  shorts: {
    well: 'Brunnen', wheel: 'Schöpfrad', spring: 'Quelle', pump: 'Pumpwerk', carrier: 'Träger', cart: 'Karren', channel: 'Bögen',
    pipe: 'Druckrohr', house: 'Haus', alley: 'Gasse', market: 'Markt', bath: 'Badehaus', dam: 'Talsperre', aqueduct: 'Aquädukt', newtown: 'Neustadt', foremanS: 'Vorarb. F',
  },
  site: '{name}, kostet {c}, plus {g} pro Sekunde. Bauen.',
  hint: 'Brunnen halten',
  skip: 'Tippen überspringt',
};

export const T = { en: EN, de: DE };

export function fill(s: string, v: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
}

export function num(n: number, lang: Lang): string {
  const sep = lang === 'de' ? '.' : ',';
  const dec = lang === 'de' ? ',' : '.';
  if (n >= 1e6) return (n / 1e6).toFixed(2).replace('.', dec) + (lang === 'de' ? ' Mio.' : 'M');
  if (n >= 1e5) return Math.round(n / 1e3) + (lang === 'de' ? ' Tsd.' : 'K');
  if (n >= 100) n = Math.round(n);
  if (n >= 1e3 && n < 1e5) return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  return String(Math.round(n * 10) / 10).replace('.', dec);
}

const ROMAN: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
export function roman(n: number): string {
  let s = '';
  for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; }
  return s;
}
