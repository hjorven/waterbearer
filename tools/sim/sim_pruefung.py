#!/usr/bin/env python3
"""Aquaedukt - unabhaengige Pruef-Simulation (Stufe 2).

Geschrieben nur aus 01-gameplay.md (Fassung 2), ohne sim.py zu lesen.
Python 3, keine Zusatzpakete.

Aufrufe:
  python3 sim_pruefung.py                 erste Stadt, aktiver Spieler
  python3 sim_pruefung.py --ereignisse    erste Stadt mit Lecks, Gewitter, Einweihungen
  python3 sim_pruefung.py --staedte       Staedte 1 bis 6 plus Endlos-Varianten
  python3 sim_pruefung.py --spieler       Spielertypen (aktiv, 5 min, 30 min, gelegentlich)
  python3 sim_pruefung.py --neu --empfehlung   Fassung 3 (Vorschlaege aus 02-pruefung.md)

Schalter:
  --nichtsparen   Kaufregel wie sim.py: Upgrades nur, wenn gerade bezahlbar
                  (sonst spart der Spieler gezielt auf Upgrades bis 3 min Einkommen)
  --neu           Aenderungen aus Stufe 2: Sparen nur auf Upgrades bis 1 min Einkommen, Talent Klaerwissen, Geschenk der ersten Stufe-2-Bauform bei 10 Stueck,
                  Steppe bis Kalkmoertel, Lagune bis Kiesfilter, Leck-Belohnung 0 s,
                  "Durstiges Haus" alle 2-4 min ab erstem Traeger (15 s Einkommen)
"""
import math
import random
import sys

# ---------------------------------------------------------------- Daten (aus 8.2)
TYPES = [
    # name, spur, stufe, L/s, kosten, sichtbar_ab
    ("Brunnen", "F", 1, 4, 26, 0),
    ("Schoepfrad", "F", 2, 32, 640, 300),
    ("Quellfassung", "F", 3, 250, 9500, 4000),
    ("Pumpwerk", "F", 4, 2000, 220000, 80000),
    ("Talsperre", "F", 5, 16000, 4.8e6, 1.6e6),
    ("Traeger", "L", 1, 2, 13, 40),
    ("Eselkarren", "L", 2, 16, 320, 300),
    ("Rinne", "L", 3, 125, 4800, 4000),
    ("Druckrohr", "L", 4, 1000, 110000, 80000),
    ("Doppelaquaedukt", "L", 5, 8000, 2.4e6, 1.6e6),
    ("Haus", "B", 1, 3, 20, 0),
    ("Gasse", "B", 2, 24, 480, 300),
    ("Marktviertel", "B", 3, 190, 7000, 4000),
    ("Badehaus", "B", 4, 1500, 160000, 80000),
    ("Neustadt", "B", 5, 12000, 3.6e6, 1.6e6),
]
START = {"Brunnen": 1, "Haus": 3}

# Upgrades aus 8.3: name, kosten, art, wert
UPGRADES = [
    ("Ledereimer", 5, "hand", 1.5),
    ("Tragjoch", 30, "hand", 2.0),
    ("Vorarbeiter Leitung", 1000, "auto", "L"),
    ("Sandfilter", 1500, "preis", 1.5),
    ("Zisterne I", 2000, "zisterne", 2),
    ("Seilwinde", 3000, "F", 1.5),
    ("Pflasterwege", 8000, "L", 1.5),
    ("Vorarbeiter Foerderung", 12000, "auto", "F"),
    ("Vorarbeiter Stadt", 12000, "auto", "B"),
    ("Wartungstrupp", 50000, "wartung", None),
    ("Zisterne II", 100000, "zisterne", 4),
    ("Kiesfilter", 150000, "preis", 2.0),
    ("Zunftsiegel", 250000, "preis", 1.5),
    ("Kalkmoertel", 400000, "L", 2.0),
    ("Stadtplan", 600000, "B", 2.0),
    ("Quellbuch", 900000, "F", 2.0),
    ("Tonrohre", 3e6, "preis", 2.0),
    ("Stadtbaumeister", 5e6, "auto", "ALL"),
    ("Zisterne III", 5e6, "zisterne", 6),
    ("Wasserrecht", 30e6, "preis", 2.0),
    ("Kanalisation", 200e6, "preis", 1.5),
    ("Klaeranlage", 400e6, "offline", 0.8),
]

LANDSCHAFTEN = ["Flusstal", "Huegelstadt", "Steppe", "Lagune", "Bergstadt", "Oase"]

TALENTE = [  # wissen, schluessel
    (10, "eimer"), (20, "traeger5"), (30, "klaerwissen"), (40, "wartung"), (55, "vorarbeiter"),
    (65, "rabatt"), (75, "baumeister"), (85, "halbsicht"), (90, "bund"),
    (100, "offline100"),
]

SPAREN = "--nichtsparen" not in sys.argv  # Spieler spart gezielt auf Upgrades
NEU = "--neu" in sys.argv
SPAR_MIN = 1.0 if NEU else 3.0  # Fassung 3: Sparen nur auf Upgrades bis 1 min Einkommen
GESCHENK = {"Traeger": "Eselkarren", "Haus": "Gasse", "Brunnen": "Schoepfrad"}
LECK_BONUS = 0 if "--neu" in sys.argv else 15
DURST = "--neu" in sys.argv
DURST_BONUS = 15
PRICE0 = 0.1
GROWTH = 1.13
RESERVE = 0.10


def milestone_mult(n):
    m = 1.0
    for s in (10, 25, 50, 100):
        if n >= s:
            m *= 2
    for s in (150, 200, 250, 300):
        if n >= s:
            m *= 1.5
    return m


def wissen_total(summe):
    return math.floor(18 * (summe / 1e9) ** (1 / 3))


class Stadt:
    def __init__(self, nr=1, wissen=0, faktor=None, landschaft=None,
                 hand_min=None, hand_aktiv=0.8, ereignisse=False,
                 seed=1, bund_bonus=0.0, volltreffer=False, sparen=None):
        self.nr = nr
        self.wissen = wissen
        self.faktor = faktor if faktor is not None else 1.4 ** (nr - 1)
        self.land = landschaft if landschaft else LANDSCHAFTEN[(nr - 1) % 6]
        self.talente = {k for w, k in TALENTE if wissen >= w}
        self.rabatt = 0.9 if "rabatt" in self.talente else 1.0
        self.hand_sek = (hand_min if hand_min is not None else (25 if nr == 1 else 10)) * 60
        self.hand_aktiv = hand_aktiv
        self.ereignisse = ereignisse
        self.rng = random.Random(seed)
        self.bund_bonus = bund_bonus
        self.volltreffer = volltreffer
        self.sparen = SPAREN if sparen is None else sparen

        self.count = {t[0]: START.get(t[0], 0) for t in TYPES}
        self.bought = {t[0]: 0 for t in TYPES}
        if "traeger5" in self.talente:
            self.count["Traeger"] += 5
        self.upg = set()
        if "eimer" in self.talente:
            self.upg |= {"Ledereimer", "Tragjoch"}
        if "wartung" in self.talente:
            self.upg.add("Wartungstrupp")
        if "vorarbeiter" in self.talente:
            self.upg |= {"Vorarbeiter Leitung", "Vorarbeiter Foerderung", "Vorarbeiter Stadt"}
        if "baumeister" in self.talente:
            self.upg.add("Stadtbaumeister")
        self.coins = 0.0
        self.life = 0.0
        self.t = 0
        self.kaeufe = []  # (t, name)
        self.erstbau = {}
        # Ereignisse
        self.lecks = []  # Zeitpunkte der Entstehung
        self.next_leck = None
        self.next_wolke = None
        self.regen_bis = -1
        self.bonus_einnahmen = 0.0
        self.verlust_lecks = 0.0

    # ----------------------------------------------------------- Rechnung
    def cost(self, name):
        base = next(t[4] for t in TYPES if t[0] == name)
        return base * GROWTH ** self.bought[name] * self.faktor * self.rabatt

    def ucost(self, u):
        return u[1] * self.faktor * self.rabatt

    def sichtbar(self, t):
        s = t[5] * self.faktor
        if "halbsicht" in self.talente:
            s *= 0.5
        return self.life >= s

    def lane_mult(self, lane):
        m = 1.0
        for u in UPGRADES:
            if u[0] in self.upg and u[2] == lane:
                m *= u[3]
        # Landschaftsregeln (11.4)
        if self.land == "Huegelstadt" and lane == "L" and self.count["Pumpwerk"] == 0:
            m *= 0.7
        if self.land == "Steppe" and lane == "L" and (("Kalkmoertel" not in self.upg) if NEU else ("Wartungstrupp" not in self.upg)):
            m *= 0.9
        if self.land == "Lagune" and lane == "F" and (("Kiesfilter" not in self.upg) if NEU else ("Sandfilter" not in self.upg)):
            m *= 0.5
        if self.land == "Bergstadt" and lane == "B" and self.count["Badehaus"] == 0:
            m *= 0.7
        if self.land == "Oase" and lane == "L":
            m *= 0.8
        if lane == "L" and self.lecks:
            m *= max(0.0, 1 - 0.05 * len(self.lecks))
        return m

    def lane_raw(self, lane, count=None):
        c = count or self.count
        return sum(t[3] * c[t[0]] * milestone_mult(c[t[0]]) for t in TYPES if t[1] == lane)

    def hand_rate(self):
        if self.t >= self.hand_sek:
            return 0.0
        eimer = 10.0
        for u in UPGRADES:
            if u[0] in self.upg and u[2] == "hand":
                eimer *= u[3]
        if self.volltreffer:
            eimer *= 1.25 * 4 / 4.3  # randvoll, aber etwas laengeres Zielen
        return eimer / 4.0 * self.hand_aktiv

    def lanes(self, count=None, hand=True):
        F = self.lane_raw("F", count) * self.lane_mult("F")
        L = self.lane_raw("L", count) * self.lane_mult("L")
        if hand:
            L += self.hand_rate()
        B = self.lane_raw("B", count) * self.lane_mult("B")
        return F, L, B

    def price(self):
        p = PRICE0
        for u in UPGRADES:
            if u[0] in self.upg and u[2] == "preis":
                p *= u[3]
        return p * (1 + 0.1 * self.wissen) * (1 + self.bund_bonus)

    def income(self, count=None, hand=True):
        F, L, B = self.lanes(count, hand)
        D = min(F, L, B)
        surplus = (F - D) + (L - D) + (B - D)
        inc = self.price() * (D + RESERVE * surplus)
        if self.t < self.regen_bis:
            inc *= 2
        return inc

    def fertig(self):
        return len(self.upg) == len(UPGRADES) and all(self.count[t[0]] > 0 for t in TYPES)

    # ----------------------------------------------------------- Kaufen
    def best_in_lane(self, lane):
        base_inc = self.income()
        best = None
        for t in TYPES:
            if t[1] != lane or not self.sichtbar(t):
                continue
            c = dict(self.count)
            c[t[0]] += 1
            gain = self.income(c) - base_inc
            cost = self.cost(t[0])
            score = cost / max(gain, 1e-12)
            if best is None or score < best[0]:
                best = (score, t[0], cost)
        return best

    def kauf_typ(self, name):
        self.coins -= self.cost(name)
        self.bought[name] += 1
        self.count[name] += 1
        if NEU and name in GESCHENK and self.count[name] == 10:
            self.count[GESCHENK[name]] += 1  # erstes Stueck der Stufe 2 geschenkt
            if GESCHENK[name] not in self.erstbau:
                self.erstbau[GESCHENK[name]] = self.t
                if self.ereignisse and self.aktiv_jetzt:
                    self.bonus(30)  # Einweihung des Geschenks
        if name not in self.erstbau:
            self.erstbau[name] = self.t
            stufe = next(t[2] for t in TYPES if t[0] == name)
            if self.ereignisse and self.aktiv_jetzt and (stufe >= 2 or not NEU):
                self.bonus(30)
        self.kaeufe.append((self.t, name))

    def bonus(self, sek):
        b = self.income() * sek
        self.coins += b
        self.life += b
        self.bonus_einnahmen += b

    def engpass(self):
        F, L, B = self.lanes()
        return min((F, "F"), (L, "L"), (B, "B"))[1]

    def spieler_kauft(self, upgrade_min=None):
        """Aktive Kaufregel aus 16.2."""
        if upgrade_min is None:
            upgrade_min = SPAR_MIN if self.sparen else 3.0
        for _ in range(500):
            inc = self.income()
            # Upgrades: sichtbar und hoechstens 3 min Einkommen -> darauf sparen
            offen = [u for u in UPGRADES if u[0] not in self.upg
                     and self.life >= 0.3 * self.ucost(u)
                     and self.ucost(u) <= upgrade_min * 60 * max(inc, 1e-9)]
            if offen:
                u = min(offen, key=self.ucost)
                if self.coins >= self.ucost(u):
                    self.coins -= self.ucost(u)
                    self.upg.add(u[0])
                    self.kaeufe.append((self.t, u[0]))
                    continue
                if self.sparen:
                    return
            lane = self.engpass()
            best = self.best_in_lane(lane)
            if best is None:
                return
            if self.coins >= best[2]:
                self.kauf_typ(best[1])
                continue
            return

    def vorarbeiter_kauft(self):
        """Vorarbeiter kaufen nur in ihrer Spur, wenn sie Engpass ist. Baumeister alles."""
        bm = "Stadtbaumeister" in self.upg
        if bm:
            self.spieler_kauft(upgrade_min=3.0)
            return
        auto = {u[3] for u in UPGRADES if u[0] in self.upg and u[2] == "auto"}
        for _ in range(500):
            lane = self.engpass()
            if lane not in auto:
                return
            best = self.best_in_lane(lane)
            if best is None or self.coins < best[2]:
                return
            self.kauf_typ(best[1])

    # ----------------------------------------------------------- Ereignisse
    def ereignis_tick(self):
        if not self.ereignisse:
            return
        phase3 = self.count["Rinne"] > 0
        if not phase3:
            if DURST and self.count["Traeger"] > 0 and self.aktiv_jetzt:
                if not hasattr(self, "next_durst"):
                    self.next_durst = self.t + self.rng.uniform(120, 240)
                if self.t >= self.next_durst:
                    if self.rng.random() < 0.8:
                        self.bonus(DURST_BONUS)
                    self.next_durst = self.t + self.rng.uniform(120, 240)
            return
        if self.next_leck is None:
            self.next_leck = self.t + self.rng.uniform(90, 150) / (2 if self.land == "Steppe" else 1)
            self.next_wolke = self.t + self.rng.uniform(480, 720)
        if self.t >= self.next_leck:
            if len(self.lecks) < 3:
                self.lecks.append(self.t)
            self.next_leck = self.t + self.rng.uniform(90, 150) / (2 if self.land == "Steppe" else 1)
        # Reparatur
        neu = []
        for t0 in self.lecks:
            if self.aktiv_jetzt and self.t - t0 >= self.reaktion:
                self.bonus(LECK_BONUS)
            elif "Wartungstrupp" in self.upg and self.t - t0 >= 20:
                pass
            else:
                neu.append(t0)
        self.lecks = neu
        if DURST and self.count["Traeger"] > 0:
            if not hasattr(self, "next_durst"):
                self.next_durst = self.t + self.rng.uniform(120, 240)
            if self.t >= self.next_durst:
                if self.aktiv_jetzt and self.rng.random() < 0.8:
                    self.bonus(DURST_BONUS)
                self.next_durst = self.t + self.rng.uniform(120, 240)
        if self.t >= self.next_wolke:
            if self.aktiv_jetzt and self.rng.random() < self.wolke_quote:
                self.regen_bis = self.t + 60
            self.next_wolke = self.t + self.rng.uniform(480, 720)

    # ----------------------------------------------------------- Lauf
    def run(self, max_t=6 * 3600, plan=None, reaktion=8, wolke_quote=0.8, log=None):
        """plan(t) -> 'aktiv' | 'offen' | 'zu'. Default immer aktiv."""
        self.reaktion = reaktion
        self.wolke_quote = wolke_quote
        letzter_kauf = 0
        self.pausen = []
        zu_seit = None
        while self.t < max_t:
            modus = plan(self.t) if plan else "aktiv"
            self.aktiv_jetzt = modus == "aktiv"
            if modus == "zu":
                if zu_seit is None:
                    zu_seit = self.t
                self.t += 1
                continue
            if zu_seit is not None:
                self.offline(self.t - zu_seit)
                zu_seit = None
            if modus != "aktiv" and self.t < self.hand_sek:
                # Nicht anwesend: niemand traegt von Hand
                pass
            hand_save = self.hand_aktiv
            if modus != "aktiv":
                self.hand_aktiv = 0
            inc = self.income()
            self.hand_aktiv = hand_save
            self.coins += inc
            self.life += inc
            self.t += 1
            n0 = len(self.kaeufe)
            if modus == "aktiv":
                self.spieler_kauft()
            else:
                self.vorarbeiter_kauft()
            self.ereignis_tick()
            if len(self.kaeufe) > n0:
                if modus == "aktiv":
                    self.pausen.append((self.t - letzter_kauf, letzter_kauf))
                letzter_kauf = self.t
            if log is not None and self.t % 600 == 0:
                log.append((self.t // 60, inc))
            if self.fertig():
                return self.t
        return None

    def offline(self, sek):
        """Gestaffelter Offline-Ertrag aus 10.2, ohne Kaeufe, ohne Hand."""
        hs = self.hand_aktiv
        self.hand_aktiv = 0
        inc = self.income()
        self.hand_aktiv = hs
        grenze = 3600
        for u in UPGRADES:
            if u[0] in self.upg and u[2] == "zisterne":
                grenze = max(grenze, u[3] * 3600)
        q1 = 0.6
        if ("klaerwissen" in self.talente) if NEU else ("Klaeranlage" in self.upg):
            q1 = 0.8
        if "offline100" in self.talente:
            q1 = 1.0
        a = min(sek, grenze)
        b = min(max(sek - grenze, 0), max(12 * 3600 - grenze, 0))
        c = min(max(sek - 12 * 3600, 0), 12 * 3600)
        ertrag = inc * (a * q1 + b * 0.25 + c * 0.10)
        self.coins += ertrag
        self.life += ertrag


def fmt(x):
    if x >= 1e9:
        return f"{x/1e9:.1f} Mrd."
    if x >= 1e6:
        return f"{x/1e6:.1f} Mio."
    if x >= 1000:
        return f"{x:,.0f}".replace(",", ".")
    return f"{x:.2f}".replace(".", ",")


def mmss(s):
    return f"{int(s//60)}:{int(s%60):02d}"


# ===================================================================== Ausgaben
def erste_stadt(ereignisse=False, volltreffer=False):
    log = []
    s = Stadt(ereignisse=ereignisse, volltreffer=volltreffer)
    t = s.run(log=log)
    print(f"Stadt fertig nach {mmss(t)} min" if t else "nicht fertig")
    print("Erste Kaeufe:")
    seen = set()
    for tt, n in s.kaeufe:
        if n not in seen:
            seen.add(n)
            print(f"  {mmss(tt):>7}  {n}")
    print("Einkommen:")
    for m, inc in log:
        print(f"  min {m:4d}: {fmt(inc)}/s")
    p = sorted(s.pausen, reverse=True)[:5]
    print("Laengste Pausen ohne Kauf:", ", ".join(f"{a/60:.1f} min bei {b/60:.0f}" for a, b in p))
    if ereignisse:
        print(f"Bonus aus Ereignissen: {fmt(s.bonus_einnahmen)}  (Lebenszeit {fmt(s.life)})")
    return s, t


FEST = [35, 11, 11, 11, 11, 11]  # Vorschlag Stufe 2: fester Wissens-Gewinn je Stadt


def staedte(n=12, endlos="faktor", ereignisse=False, wissen_modus="formel", sparen=None, endlos_gain=10):
    """endlos: 'faktor' = x1,4 laeuft weiter; 'stopp' = Faktor bleibt ab Stadt 6;
    'bund' = Faktor bleibt + 5 % Bonus je Bund-Stadt."""
    summe = 0.0
    wissen = 0
    total = 0
    rows = []
    for nr in range(1, n + 1):
        if endlos == "faktor" or nr <= 6:
            f = 1.4 ** (nr - 1)
        else:
            f = 1.4 ** 5
        bund = 0.05 * max(0, nr - 6) if endlos == "bund" else 0.0
        s = Stadt(nr=nr, wissen=wissen, faktor=f, ereignisse=ereignisse, bund_bonus=bund, seed=nr, sparen=sparen)
        t = s.run(max_t=12 * 3600)
        if t is None:
            rows.append((nr, s.land, wissen, None, 0, total))
            break
        summe += s.life
        if wissen_modus == "formel":
            neu = wissen_total(summe)
        else:
            neu = wissen + (FEST[nr - 1] if nr <= 6 else endlos_gain)
        gain = neu - wissen
        total += t
        pmax = max(a for a, _ in s.pausen) / 60
        rows.append((nr, s.land, wissen, t, gain, total, pmax, s.life))
        wissen = neu
    return rows


def druck_staedte(rows, titel):
    print(f"\n{titel}")
    print("Stadt  Landschaft    Wissen  fertig    +Wissen  Summe     Pause   Muenzen")
    for r in rows:
        if r[3] is None:
            print(f"{r[0]:5d}  {r[1]:12s}  {r[2]:6d}  nicht fertig in 12 h")
            continue
        print(f"{r[0]:5d}  {r[1]:12s}  {r[2]:6d}  {r[3]/60:6.0f} min  +{r[4]:3d}   {r[5]/3600:5.1f} h  {r[6]:4.1f} min  {fmt(r[7])}")


def spielertypen():
    def alle(n, erste=0):
        return lambda t: "aktiv" if (t < erste or (t - erste) % (n * 60) < 30) else "offen"

    def gelegentlich(t):
        if t < 1800:
            return "aktiv"
        r = (t - 1800) % (4 * 3600)
        return "aktiv" if r >= 4 * 3600 - 300 else "zu"

    def abends(t):
        # 30 min erster Abend, dann taeglich 2x 10 min (morgens, abends), Spiel zu dazwischen
        if t < 1800:
            return "aktiv"
        r = (t - 1800) % (12 * 3600)
        return "aktiv" if r >= 12 * 3600 - 600 else "zu"

    typen = [
        ("Aktiv", None),
        ("Alle 5 Minuten (Spiel offen)", alle(5)),
        ("Alle 30 Minuten nach 10 min (Spiel offen)", alle(30, 600)),
        ("Gelegentlich: 30 min, dann alle 4 h 5 min", gelegentlich),
        ("Zweimal taeglich 10 min", abends),
    ]
    print("\nSpielertypen, erste Stadt")
    for name, plan in typen:
        s = Stadt()
        t = s.run(max_t=5 * 24 * 3600, plan=plan)
        aktiv = sum(1 for x in range(t or 0) if (plan is None or plan(x) == "aktiv"))
        ph = {k: s.erstbau.get(k) for k in ("Eselkarren", "Rinne", "Druckrohr", "Doppelaquaedukt")}
        phs = "  ".join(f"{k[:5]} {v/3600:.1f}h" if v else f"{k[:5]} -" for k, v in ph.items())
        print(f"  {name:45s} fertig {t/3600:5.1f} h, aktiv {aktiv/60:5.0f} min | {phs}" if t else f"  {name}: nicht fertig")


if __name__ == "__main__":
    a = sys.argv[1:]
    if not [x for x in a if x not in ("--nichtsparen", "--neu")]:
        erste_stadt()
    if "--ereignisse" in a:
        print("== ohne Ereignisse"); erste_stadt()
        print("\n== mit Ereignissen (aktiv, Reaktion 8 s, 80 % Wolken)"); erste_stadt(ereignisse=True)
        print("\n== mit Ereignissen und Volltreffer"); erste_stadt(ereignisse=True, volltreffer=True)
    if "--staedte" in a:
        for sp in (False, True):
            st = "spart auf Upgrades" if sp else "kauft gierig (wie sim.py)"
            druck_staedte(staedte(10, "faktor", sparen=sp), f"[{st}] Fassung 2: Wissen per Formel, Faktor 1,4 laeuft weiter")
            druck_staedte(staedte(10, "faktor", wissen_modus="fest", sparen=sp), f"[{st}] Wissen fest 35/+11, Faktor 1,4 laeuft weiter")
            druck_staedte(staedte(12, "stopp", wissen_modus="fest", sparen=sp), f"[{st}] Wissen fest, Endlos: Faktor bleibt ab Stadt 6")
            druck_staedte(staedte(12, "bund", wissen_modus="fest", sparen=sp, endlos_gain=0), f"[{st}] Wissen fest, Endlos: Faktor bleibt, kein Wissen, +5 % je Bund-Stadt")
    if "--spieler" in a:
        spielertypen()
    if "--empfehlung" in a:
        for sp in (False, True):
            for ev in (False, True):
                st = ("spart auf Upgrades" if sp else "kauft gierig") + (", mit Ereignissen" if ev else ", ohne Ereignisse")
                druck_staedte(staedte(20, "stopp", wissen_modus="fest", sparen=sp, endlos_gain=3, ereignisse=ev),
                              f"[{st}] Wissen fest 35/+11, Endlos: Faktor bleibt, +3 Wissen je Stadt")
