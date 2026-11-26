"""Reads every output of a recalculated scenario workbook into JSON.
Usage: python3 extract.py <calc.xlsx> <scenario.json> <out.json>"""
import json, sys
import openpyxl

calc, scen_path, out = sys.argv[1:4]
wb = openpyxl.load_workbook(calc, data_only=True)
sc = json.load(open(scen_path))
SHEET = {"A": "Equity Desk A", "B": "Equity Desk B", "C": "Commodity Desk"}

def v(x):
    return None if x is None else (x if isinstance(x, str) else repr(float(x)) if isinstance(x, float) else x)

res = {"slips": {}, "phasePrices": {}, "positions": {}, "leaderboard": [], "fairness": {}, "checks": {}}
for ph in ("1", "2", "3"):
    res["slips"][ph] = {}
    for d in "ABC":
        ws = wb[f"P{ph} {SHEET[d]}"]
        rows = []
        for i in range(len(sc["phases"][ph]["desks"][d])):
            r = 12 + i
            rows.append({"check": ws.cell(r, 28).value, "valid": ws.cell(r, 29).value, "sets": ws.cell(r, 30).value,
                         "value": v(ws.cell(r, 8).value), "after": ws.cell(r, 18).value, "base": v(ws.cell(r, 19).value),
                         "low": v(ws.cell(r, 20).value), "high": v(ws.cell(r, 21).value)})
        res["slips"][ph][d] = rows
    pp = wb["Phase Prices"]
    r0 = {"1": 6, "2": 20, "3": 34}[ph]
    res["phasePrices"][ph] = [{
        "opening": v(pp.cell(r0 + i, 4).value), "impact": v(pp.cell(r0 + i, 5).value), "reference": v(pp.cell(r0 + i, 6).value),
        "validTrades": pp.cell(r0 + i, 7).value, "lotsTraded": pp.cell(r0 + i, 8).value, "priceSetting": pp.cell(r0 + i, 9).value,
        "lastTraded": v(pp.cell(r0 + i, 10).value), "move": v(pp.cell(r0 + i, 11).value), "news": v(pp.cell(r0 + i, 12).value),
        "newsPrice": v(pp.cell(r0 + i, 13).value), "suggested": v(pp.cell(r0 + i, 14).value), "used": v(pp.cell(r0 + i, 16).value),
    } for i in range(10)]
    pos = wb["Positions"]
    p0 = {"1": 25, "2": 45, "3": 65}[ph]
    res["positions"][ph] = [{"lots": [pos.cell(p0 + t, 3 + a).value for a in range(10)], "cash": v(pos.cell(p0 + t, 13).value)} for t in range(15)]
lb = wb["Leaderboard"]
for t in range(15):
    r = 8 + t
    res["leaderboard"].append({"team": lb.cell(r, 14).value, "start": v(lb.cell(r, 15).value), "after1": v(lb.cell(r, 16).value),
                               "after2": v(lb.cell(r, 17).value), "final": v(lb.cell(r, 18).value), "live": v(lb.cell(r, 19).value),
                               "cash": v(lb.cell(r, 20).value), "trades": lb.cell(r, 23).value, "rank": lb.cell(r, 24).value})
fc = wb["Fairness Check"]
res["fairness"] = {"prices": [[v(fc.cell(5 + a, 3 + k).value) for k in range(4)] for a in range(10)],
                   "gaps": [v(fc.cell(40, 3 + k).value) for k in range(4)], "verdict": fc["C43"].value}
c = wb["Control"]
res["checks"] = {c.cell(r, 1).value: c.cell(r, 2).value for r in range(18, 27)}
json.dump(res, open(out, "w"), indent=1)
print(out, res["checks"])
