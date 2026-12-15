#!/usr/bin/env python3
"""Waterbearer (Aquaedukt) - Nachrechnung Stufe 4 (Design-Pruefung).

Rechnet die zwei Ergaenzungen aus 03-design.md nach, auf Basis von
../pruefung/sim_pruefung.py --neu (Fassung 3, unveraendert importiert):

  1. Vorarbeiter laufen im Spiel immer (auch waehrend der Spieler aktiv ist)
     und handeln dabei VOR dem Spieler (sie reagieren sofort, der Spieler nicht).
     Varianten: Referenz (nur wenn nicht aktiv), immer ohne Sparregel,
     immer mit Sparregel (nur Geld ueber dem "Spart auf"-Ziel).
  2. Abwesenheit: die ersten 10 min voller Ertrag ohne Kaeufe, danach Baender
     ab Beginn der Abwesenheit gezaehlt.

Aufrufe:
  python3 sim_stufe4.py --vorarbeiter    20 Staedte, vier Spielweisen, drei Varianten
  python3 sim_stufe4.py --spieler        Spielertypen erste Stadt (und Stadt 4)
  python3 sim_stufe4.py --abwesenheit    Gelegenheitsspieler mit und ohne 10 min
  python3 sim_stufe4.py --reserve        Vorarbeiter-Reserve 1 min gegen 3 min (Spielertypen)
  python3 sim_stufe4.py --vorarbeiter3   Reserve 1 min gegen 3 min, 20 Staedte aktiv
  python3 sim_stufe4.py --alles
"""
import os
import sys

_argv = sys.argv
sys.argv = [_argv[0], "--neu"]  # Fassung 3 der Referenz
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "pruefung"))
import sim_pruefung as R  # noqa: E402
sys.argv = _argv

VOLL_SEK = 600  # 10 min voller Ertrag nach dem Verdecken


class Stadt4(R.Stadt):
    def __init__(self, *a, vorarbeiter="referenz", voll_sek=0, reserve_min=1.0, **k):
        super().__init__(*a, **k)
        self.va_modus = vorarbeiter  # referenz | immer | sparregel | zisterne
        self.voll_sek = voll_sek
        self.zisterne = 0.0  # Zisternen-Ertrag, den nur der Spieler ausgibt
        self.reserve_min = reserve_min  # Vorarbeiter schonen Upgrades bis so viele Minuten Einkommen

    # "Spart auf"-Ziel wie im Knopf: billigstes sichtbares Upgrade bis 1 min Einkommen
    def sparziel(self, minuten=1.0):
        inc = self.income()
        offen = [u for u in R.UPGRADES if u[0] not in self.upg
                 and self.life >= 0.3 * self.ucost(u)
                 and self.ucost(u) <= minuten * 60 * max(inc, 1e-9)]
        return min((self.ucost(u) for u in offen), default=0.0)

    def vorarbeiter_kauft(self):
        if "Stadtbaumeister" in self.upg and self.va_modus == "zisterne" and self.zisterne > 0:
            # Vereinfachung: Baumeister kauft gar nicht, solange ein Rest besteht
            # (strenger als das Design "nur Geld ueber dem Rest"; wirkt erst ab Stadt 6)
            return
        if "Stadtbaumeister" in self.upg:
            # Baumeister kauft wie der Spieler und spart selbst auf Upgrades bis 3 min
            # (nur bei sparender Spielweise; die Sparregel gilt hier nicht gesondert)
            self.spieler_kauft(upgrade_min=3.0)
            return
        auto = {u[3] for u in R.UPGRADES if u[0] in self.upg and u[2] == "auto"}
        for _ in range(500):
            lane = self.engpass()
            if lane not in auto:
                return
            best = self.best_in_lane(lane)
            if best is None:
                return
            reserve = 0.0
            if self.va_modus in ("sparregel", "zisterne"):
                reserve = self.sparziel(self.reserve_min)
            if self.va_modus == "zisterne":
                reserve = max(reserve, self.zisterne)
            if self.coins - best[2] < reserve:
                return
            self.kauf_typ(best[1])

    def offline(self, sek):
        vorher = self.coins
        self._offline(sek)
        self.zisterne += self.coins - vorher  # nicht ausgegebene Reste summieren sich

    def _offline(self, sek):
        if self.voll_sek <= 0:
            return R.Stadt.offline(self, sek)
        hs = self.hand_aktiv
        self.hand_aktiv = 0
        inc = self.income()
        self.hand_aktiv = hs
        grenze = 3600
        for u in R.UPGRADES:
            if u[0] in self.upg and u[2] == "zisterne":
                grenze = max(grenze, u[3] * 3600)
        q1 = 0.8 if "klaerwissen" in self.talente else 0.6
        if "offline100" in self.talente:
            q1 = 1.0
        v = min(sek, self.voll_sek)
        a = min(sek, grenze) - v
        b = min(max(sek - grenze, 0), max(12 * 3600 - grenze, 0))
        c = min(max(sek - 12 * 3600, 0), 12 * 3600)
        ertrag = inc * (v * 1.0 + a * q1 + b * 0.25 + c * 0.10)
        self.coins += ertrag
        self.life += ertrag

    def run(self, max_t=6 * 3600, plan=None, reaktion=8, wolke_quote=0.8, log=None):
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
                if self.va_modus != "referenz":
                    self.vorarbeiter_kauft()  # Vorarbeiter reagieren vor dem Spieler
                c0 = self.coins
                self.spieler_kauft()
                self.zisterne = max(0.0, self.zisterne - max(0.0, c0 - self.coins))
            else:
                self.vorarbeiter_kauft()
            self.ereignis_tick()
            if len(self.kaeufe) > n0:
                if modus == "aktiv":
                    self.pausen.append((self.t - letzter_kauf, letzter_kauf))
                letzter_kauf = self.t
            if self.fertig():
                return self.t
        return None


def kette(n=20, sparen=False, ereignisse=False, vorarbeiter="referenz"):
    wissen, total, rows = 0, 0, []
    for nr in range(1, n + 1):
        f = 1.4 ** (nr - 1) if nr <= 6 else 1.4 ** 5
        s = Stadt4(nr=nr, wissen=wissen, faktor=f, ereignisse=ereignisse, seed=nr,
                   sparen=sparen, vorarbeiter=vorarbeiter)
        t = s.run(max_t=12 * 3600)
        if t is None:
            rows.append((nr, None, None))
            break
        total += t
        pmax = max((a for a, _ in s.pausen), default=0) / 60
        rows.append((nr, t, pmax))
        wissen += R.FEST[nr - 1] if nr <= 6 else 3
    return rows


def vorarbeiter():
    print("== Vorarbeiter im aktiven Spiel: Minuten je Stadt (Pause = laengste Kaufpause)")
    for sp in (False, True):
        for ev in (False, True):
            name = ("spart" if sp else "gierig") + (", Ereignisse" if ev else "")
            res = {m: kette(20, sp, ev, m) for m in ("referenz", "immer", "sparregel")}
            print(f"\n[{name}]  Stadt: Referenz | immer ohne Regel | immer mit Sparregel")
            summe = {m: 0 for m in res}
            for i in range(20):
                z = []
                for m in res:
                    nr, t, p = res[m][i]
                    if i < 6:
                        summe[m] += t
                    z.append(f"{t/60:6.1f} ({p:3.1f})")
                d1 = (res["immer"][i][1] / res["referenz"][i][1] - 1) * 100
                d2 = (res["sparregel"][i][1] / res["referenz"][i][1] - 1) * 100
                print(f"  {i+1:2d}: " + " | ".join(z) + f"   {d1:+5.1f} %  {d2:+5.1f} %")
            print("  Summe Staedte 1-6 (h): " + " | ".join(f"{summe[m]/3600:5.2f}" for m in res))


def plaene():
    def alle(n, erste=0, zwischen="offen"):
        return lambda t: "aktiv" if (t < erste or (t - erste) % (n * 60) < 30) else zwischen

    def gelegentlich(t):
        if t < 1800:
            return "aktiv"
        r = (t - 1800) % (4 * 3600)
        return "aktiv" if r >= 4 * 3600 - 300 else "zu"

    def zweimal(t):
        if t < 1800:
            return "aktiv"
        r = (t - 1800) % (12 * 3600)
        return "aktiv" if r >= 12 * 3600 - 600 else "zu"

    return [
        ("Alle 5 min, Fenster sichtbar", alle(5)),
        ("Alle 5 min, Tab verdeckt", alle(5, 0, "zu")),
        ("Alle 30 min, Fenster sichtbar", alle(30, 600)),
        ("Alle 30 min, Tab verdeckt", alle(30, 600, "zu")),
        ("Gelegentlich 4 h", gelegentlich),
        ("Zweimal taeglich", zweimal),
    ]


def spieler(sparen=False):
    for nr, wissen in ((1, 0), (4, 57)):
        print(f"\n== Spielertypen Stadt {nr}, Spieler {'spart' if sparen else 'gierig'}: Echtzeit bis fertig (h)")
        print("  Typ                                  Referenz   immer  Sparregel  +Zisterne | dasselbe mit 10 min voll")
        for name, plan in plaene():
            out = []
            for voll in (0, VOLL_SEK):
              for va in ("referenz", "immer", "sparregel", "zisterne"):
                s = Stadt4(nr=nr, wissen=wissen, faktor=1.4 ** (nr - 1), sparen=sparen,
                           vorarbeiter=va, voll_sek=voll, seed=nr)
                t = s.run(max_t=6 * 24 * 3600, plan=plan)
                out.append(f"{t/3600:7.2f}" if t else "   -   ")
            print(f"  {name:36s} " + "  ".join(out))


def reserve():
    """Vorarbeiter-Reserve 1 min gegen 3 min, finale Regeln (Zisterne, 10 min voll)."""
    def ohne_va(t):
        return None
    for sp in (False, True):
        for nr, wissen in ((1, 0), (4, 57)):
            print(f"\n== Reserve 1 min / 3 min, Zisterne und 10 min voll, Stadt {nr}, Spieler {'spart' if sp else 'gierig'} (h)")
            for name, plan in [("Aktiv", None)] + plaene():
                out = []
                for rm in (1.0, 3.0):
                    s = Stadt4(nr=nr, wissen=wissen, faktor=1.4 ** (nr - 1), sparen=sp, vorarbeiter="zisterne",
                               voll_sek=VOLL_SEK, reserve_min=rm, seed=nr)
                    t = s.run(max_t=6 * 24 * 3600, plan=plan)
                    out.append(f"{t/3600:7.2f}" if t else "   -   ")
                print(f"  {name:36s} " + "  ".join(out))


def kette_reserve(sparen, ereignisse, rm):
    wissen, rows = 0, []
    for nr in range(1, 21):
        f = 1.4 ** (nr - 1) if nr <= 6 else 1.4 ** 5
        s = Stadt4(nr=nr, wissen=wissen, faktor=f, ereignisse=ereignisse, seed=nr, sparen=sparen,
                   vorarbeiter="zisterne", reserve_min=rm)
        rows.append(s.run(max_t=12 * 3600))
        wissen += R.FEST[nr - 1] if nr <= 6 else 3
    return rows


def vorarbeiter3():
    print("== Aktives Spiel, 20 Staedte: Referenz | Reserve 1 min | Reserve 3 min (min)")
    for sp in (False, True):
        for ev in (False, True):
            ref = kette(20, sp, ev, "referenz")
            r1 = kette_reserve(sp, ev, 1.0)
            r3 = kette_reserve(sp, ev, 3.0)
            print(f"\n[{'spart' if sp else 'gierig'}{', Ereignisse' if ev else ''}]")
            for i in range(20):
                t0 = ref[i][1]
                print(f"  {i+1:2d}: {t0/60:6.1f} | {r1[i]/60:6.1f} ({(r1[i]/t0-1)*100:+5.1f} %) | {r3[i]/60:6.1f} ({(r3[i]/t0-1)*100:+5.1f} %)")
            print(f"  Summe 1-6 (h): {sum(r[1] for r in ref[:6])/3600:5.2f} | {sum(r1[:6])/3600:5.2f} | {sum(r3[:6])/3600:5.2f}")


if __name__ == "__main__":
    a = sys.argv[1:]
    if "--vorarbeiter" in a or "--alles" in a:
        vorarbeiter()
    if "--spieler" in a or "--abwesenheit" in a or "--alles" in a:
        spieler()
        spieler(sparen=True)
    if "--reserve" in a or "--alles" in a:
        reserve()
    if "--vorarbeiter3" in a or "--alles" in a:
        vorarbeiter3()
