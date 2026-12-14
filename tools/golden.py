#!/usr/bin/env python3
"""Writes tests/parity/golden.json from the reference simulations (tools/sim).

python3 -I tools/golden.py           all runs (a few minutes)
python3 -I tools/golden.py --quick   town 1 only
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
_argv = sys.argv
sys.argv = [_argv[0], "--neu"]
sys.path.insert(0, os.path.join(HERE, "sim"))
import sim_pruefung as R  # noqa: E402
import sim_stufe4 as S4  # noqa: E402
sys.argv = _argv
QUICK = "--quick" in sys.argv

out = {}


def town1(sparen, ereignisse=False):
    log = []
    s = R.Stadt(ereignisse=ereignisse, sparen=sparen)
    t = s.run(log=log)
    first = {}
    for tt, n in s.kaeufe:
        first.setdefault(n, tt)
    return {"done": t, "first": first, "income": [[m, inc] for m, inc in log],
            "zeroGain": 0, "pause": max(a for a, _ in s.pausen)}


out["town1_greedy"] = town1(False)
out["town1_saving"] = town1(True)
out["town1_greedy_events"] = town1(False, True)
if not QUICK:
    for sp in (False, True):
        key = "saving" if sp else "greedy"
        rows = R.staedte(20, "stopp", wissen_modus="fest", sparen=sp, endlos_gain=3)
        out["chain_" + key] = [r[3] for r in rows]
        rows = S4.kette(20, sp, False, "zisterne")
        out["chain4_" + key] = [r[1] for r in rows]
        types = {}
        for name, plan in S4.plaene():
            s = S4.Stadt4(nr=1, wissen=0, faktor=1.0, sparen=sp, vorarbeiter="zisterne", voll_sek=S4.VOLL_SEK, seed=1)
            types[name] = s.run(max_t=6 * 24 * 3600, plan=plan)
        out["types_" + key] = types
path = os.path.join(HERE, "..", "tests", "parity", "golden.json")
with open(path, "w") as f:
    json.dump(out, f, indent=1)
print("written", path)
