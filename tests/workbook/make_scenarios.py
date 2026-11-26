"""Builds test scenarios, types them into copies of Round2_Model.xlsx exactly as brokers and the organiser would,
and writes the scenario inputs as JSON so the website engine can replay the same slips.

Usage: python3 make_scenarios.py <Round2_Model.xlsx> <out_dir>
"""
import json, random, sys, os
from decimal import Decimal as D, ROUND_HALF_UP
import openpyxl

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

ASSETS = ["Reliance Industries", "Infosys", "Hindustan Unilever", "Sun Pharmaceutical", "Larsen and Toubro",
          "Mahindra and Mahindra", "Gold", "Silver", "Crude Oil", "Copper"]
DESK_OF = [1, 1, 1, 2, 2, 2, 3, 3, 3, 3]
DESK_CODE = {1: "A", 2: "B", 3: "C"}
SHEET = {1: "Equity Desk A", 2: "Equity Desk B", 3: "Commodity Desk"}
OPEN1 = [D("1311"), D("1128.2"), D("1977.1"), D("1773.4"), D("3944.4"), D("2961.9"), D("143234"), D("187735"), D("8364"), D("1368.05")]
START = [
    [120, 106, 71, 0, 0, 0, 0, 8, 0, 10], [122, 136, 0, 0, 28, 0, 7, 0, 0, 13], [92, 138, 0, 0, 37, 0, 0, 7, 18, 0],
    [160, 0, 64, 47, 0, 0, 8, 0, 20, 0], [118, 0, 69, 73, 0, 0, 9, 0, 0, 11], [96, 0, 92, 64, 0, 0, 0, 8, 15, 0],
    [66, 0, 0, 98, 41, 0, 8, 0, 19, 0], [0, 76, 71, 0, 0, 65, 0, 9, 14, 0], [0, 102, 71, 0, 0, 56, 0, 9, 0, 8],
    [0, 101, 0, 70, 46, 0, 0, 9, 0, 8], [0, 126, 0, 0, 25, 61, 9, 0, 0, 11], [0, 138, 0, 0, 37, 40, 0, 8, 15, 0],
    [0, 0, 65, 66, 0, 60, 10, 0, 0, 10], [0, 0, 91, 64, 0, 44, 0, 9, 13, 0], [0, 0, 0, 99, 37, 33, 10, 0, 17, 0]]

def r2(x):
    return x.quantize(D("0.01"), rounding=ROUND_HALF_UP)

SCENARIOS = [
    dict(name="A_default_15pct", seed=11, circuit="0.15", base=1, wn="0.5", wt="0.5", minv="0", limit="0.35",
         swans={2: [D("-0.0593")] * 6 + [D(0)] * 4, 3: [D("0.0532")] * 6 + [D(0)] * 4},
         swan_at={2: 0.5, 3: 0.4}, slips=45, overrides={}, cancels=3, names=None),
    dict(name="B_moving_band", seed=22, circuit="0.12", base=2, wn="0.4", wt="0.6", minv="50000", limit="0.3",
         swans={1: [D(0), D("-0.08"), D(0), D(0), D("0.05"), D(0), D("0.03"), D(0), D(0), D("-0.04")],
                2: [D("-0.0593")] * 6 + [D(0)] * 4, 3: [D("0.0532")] * 6 + [D(0)] * 4},
         swan_at={1: 0.3, 2: 0.6, 3: 0.0}, slips=55, overrides={1: {2: "1300.55", 8: "180000"}, 2: {5: "3500"}}, cancels=4,
         names=["Alpha Capital", "Bull Run", "Chartists", "Delta Desk", "Equinox", "Fibonacci", "Gamma Gains", "Hedgehogs",
                "Ichimoku", "Jade Traders", "Kite Fund", "Long Haul", "Momentum", "Nifty Ninjas", "Options Club"]),
    dict(name="C_workbook_10pct_edges", seed=33, circuit="0.1", base=1, wn="0.5", wt="0.5", minv="0", limit="0.35",
         swans={2: [D("-0.0593")] * 6 + [D(0)] * 4}, swan_at={2: 0.7}, slips=40, overrides={}, cancels=2, names=None),
]

def build(sc):
    rnd = random.Random(sc["seed"])
    wb = openpyxl.load_workbook(SRC)
    names = sc["names"] or [f"Team {i:02d}" for i in range(1, 16)]
    if sc["names"]:
        for i, n in enumerate(names):
            wb["Teams"].cell(6 + i, 2).value = n
    c = wb["Control"]
    c["B4"] = "Final results"
    c["B10"] = float(sc["circuit"]); c["B11"] = sc["base"]; c["B12"] = float(sc["wn"]); c["B13"] = float(sc["wt"])
    c["B14"] = float(sc["minv"]); c["B15"] = float(sc["limit"])
    bs = wb["Black Swan"]
    for ph, imps in sc["swans"].items():
        r0 = {1: 10, 2: 32, 3: 54}[ph]
        for i, v in enumerate(imps):
            bs.cell(r0 + i, 3).value = float(v)
    pp = wb["Phase Prices"]
    for ph, ov in sc["overrides"].items():
        r0 = {1: 6, 2: 20, 3: 34}[ph]
        for aid, val in ov.items():
            pp.cell(r0 + aid - 1, 15).value = float(val)

    lots = [row[:] for row in START]
    news_ws = wb["News"]
    NEWS = {ph: [D(str(news_ws.cell(r0 + i, 4).value)) for i in range(10)] for ph, r0 in ((1, 6), (2, 20), (3, 34))}
    open_est = OPEN1[:]  # estimate of the phase opening
    est = OPEN1[:]       # estimate of the running price
    limit_pct = D(sc["limit"])
    totals = [sum(START[t][a] for t in range(15)) for a in range(10)]
    limits = [int(totals[a] * limit_pct) for a in range(10)]
    band = D(sc["circuit"]) - D("0.02")
    scenario = {"name": sc["name"], "settings": {k: sc[k] for k in ("circuit", "base", "wn", "wt", "minv", "limit")},
                "names": names, "phases": {}}
    for ph in (1, 2, 3):
        per_desk = {1: [], 2: [], 3: []}
        if ph == 1 and sc["base"] == 1:
            # slips exactly on and just outside the band, priced off the Phase 1 opening
            cpct = D(sc["circuit"])
            for a in (0, 4, 6, 9):
                lo, hi = r2(OPEN1[a] * (1 - cpct)), r2(OPEN1[a] * (1 + cpct))
                holders = [t for t in range(15) if START[t][a] > 0]
                s0, b0 = holders[0], (holders[0] + 7) % 15
                for pr in (hi, lo, hi + D("0.01"), lo - D("0.01")):
                    per_desk[DESK_OF[a]].append({"buyer": names[b0], "seller": names[s0], "asset": ASSETS[a], "qty": 1, "price": str(pr), "cancel": False})
        for n in range(sc["slips"] * 3):
            desk = rnd.choice([1, 2, 3])
            if len(per_desk[desk]) >= 140:
                continue
            assets = [i for i in range(10) if DESK_OF[i] == desk]
            a = rnd.choice(assets)
            holders = [t for t in range(15) if lots[t][a] > 0]
            kind = rnd.random()
            seller = rnd.choice(holders) if holders else rnd.randrange(15)
            buyer = rnd.choice([t for t in range(15) if t != seller])
            big = a < 6
            q = rnd.randint(1, 12 if big else 2)
            mv = D(str(round(rnd.uniform(-float(band), float(band)), 4)))
            centre = est[a] if sc["base"] == 2 else open_est[a]
            price = r2(centre * (1 + mv))
            row = {"buyer": names[buyer], "seller": names[seller], "asset": ASSETS[a], "qty": q, "price": str(price), "cancel": False}
            if kind < 0.05:   row["price"] = str(r2(est[a] * D("1.25")))          # outside the circuit
            elif kind < 0.08: row["qty"] = lots[seller][a] + rnd.randint(1, 30)  # more than the seller holds
            elif kind < 0.10: row["qty"] = 2000 if big else 60                 # cash or position limit
            elif kind < 0.12: row["seller"] = row["buyer"]                     # same team
            elif kind < 0.13: row["buyer"] = "Nobody Ltd"                      # not on the list
            elif kind < 0.14: row["asset"] = ASSETS[rnd.choice([i for i in range(10) if DESK_OF[i] != desk])]  # wrong desk
            elif kind < 0.15: row["qty"] = 2.5                                  # fractional lots
            elif kind < 0.16: row["price"] = str(price) + "7"                  # 3 decimals
            elif kind < 0.17: row["price"] = "0"
            elif kind < 0.22: row["qty"] = rnd.randint(40, 120) if big else rnd.randint(5, 14)  # big buys towards the limit
            if row["seller"] == row["buyer"] or row["buyer"] == "Nobody Ltd":
                pass
            else:
                if row["asset"] == ASSETS[a] and isinstance(row["qty"], int):
                    try:
                        if lots[seller][a] >= row["qty"]:
                            lots[seller][a] -= row["qty"]; lots[buyer][a] += row["qty"]
                            est[a] = D(row["price"]) if D(row["price"]) > 0 else est[a]
                    except Exception:
                        pass
            per_desk[desk].append(row)
        # targeted slips: a buy that breaks the position limit and a run of buys that drains a team's cash
        for a in (0, 1, 3):
            buyer = max(range(15), key=lambda t: lots[t][a])
            need = limits[a] - lots[buyer][a] + 1
            sellers = [t for t in range(15) if t != buyer and lots[t][a] >= need]
            if sellers and need > 0:
                centre = est[a] if sc["base"] == 2 else open_est[a]
                per_desk[DESK_OF[a]].insert(rnd.randrange(len(per_desk[DESK_OF[a]]) + 1), {"buyer": names[buyer], "seller": names[sellers[0]],
                    "asset": ASSETS[a], "qty": need, "price": str(r2(centre)), "cancel": False})
        drain = rnd.randrange(15)
        start_at = rnd.randrange(len(per_desk[1]) + 1)
        k = 0
        for a in (1, 0, 2, 1, 0, 2):
            holders = sorted([t for t in range(15) if t != drain and lots[t][a] > 0], key=lambda t: -lots[t][a])
            if not holders:
                continue
            q = lots[holders[0]][a]
            centre = est[a] if sc["base"] == 2 else open_est[a]
            per_desk[1].insert(start_at + k, {"buyer": names[drain], "seller": names[holders[0]], "asset": ASSETS[a], "qty": q,
                                              "price": str(r2(centre)), "cancel": False})
            k += 1
        # cancellations
        for _ in range(sc["cancels"]):
            desk = rnd.choice([1, 2, 3])
            if per_desk[desk]:
                rnd.choice(per_desk[desk])["cancel"] = True
        cut = None
        if ph in sc["swans"] and ph in sc["swan_at"]:
            frac = sc["swan_at"][ph]
            cut = {DESK_CODE[d]: int(len(per_desk[d]) * frac) for d in (1, 2, 3)}
            r0 = {1: 21, 2: 43, 3: 65}[ph]
            for i, d in enumerate("ABC"):
                bs.cell(r0, 3 + i).value = cut[d]
            for i in range(10):
                if sc["swans"][ph][i] != 0:
                    est[i] = r2(open_est[i] * (1 + sc["swans"][ph][i]))
        # type the slips
        for d in (1, 2, 3):
            ws = wb[f"P{ph} {SHEET[d]}"]
            for i, row in enumerate(per_desk[d]):
                r = 12 + i
                ws.cell(r, 2).value = row["buyer"]; ws.cell(r, 3).value = row["seller"]; ws.cell(r, 4).value = row["asset"]
                ws.cell(r, 5).value = row["qty"]; ws.cell(r, 6).value = float(row["price"])
                if row["cancel"]:
                    ws.cell(r, 7).value = "X"
        scenario["phases"][ph] = {"desks": {DESK_CODE[d]: per_desk[d] for d in (1, 2, 3)}, "cutoff": cut,
                                  "impacts": [str(x) for x in sc["swans"][ph]] if ph in sc["swans"] else None,
                                  "overrides": sc["overrides"].get(ph, {})}
        # estimate of the next opening, to keep most slips of the next phase inside the band
        for i in range(10):
            imp = sc["swans"][ph][i] if ph in sc["swans"] else D(0)
            ref = r2(open_est[i] * (1 + imp))
            nxt = r2(ref * (1 + D(sc["wn"]) * NEWS[ph][i]) + D(sc["wt"]) * (est[i] - ref))
            open_est[i] = nxt; est[i] = nxt
    path = os.path.join(OUT, sc["name"] + ".xlsx")
    wb.save(path)
    json.dump(scenario, open(os.path.join(OUT, sc["name"] + ".scenario.json"), "w"), indent=1)
    print("built", path, {ph: {d: len(v) for d, v in scenario["phases"][ph]["desks"].items()} for ph in (1, 2, 3)})

for sc in SCENARIOS:
    build(sc)
