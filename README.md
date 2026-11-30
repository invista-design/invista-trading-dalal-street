# Market Mayhem · Dalal Street Challenge

The website for the Finals of the InVista trading competition. 15 teams trade 6 stocks and 4 commodities with one another over 3 phases. Teams agree a deal, sign a buyer slip and a seller slip and take both to the broker of the desk, who registers the trade once. The website replaces Round2_Model.xlsx: every rule, price and ranking comes from its formulas.

This is a new website. It shares nothing with the Round 1 Trading Simulation site.

## What is built

| Part | Path | Who uses it |
| --- | --- | --- |
| Landing page | / | Everyone |
| Team sign in and dashboard | /login, /team | 15 teams: portfolio overview, a profile of each company and commodity (Companies tab), holdings with the average buying price and profit or loss of each holding, the result of every finished phase (total and by asset), market watch, news with a popup when the organiser releases it, trade history, leaderboard when switched on, trade notifications and the black swan announcement |
| Broker desk | /staff, /broker | 3 brokers, 1 per desk: slip entry with a check step, ticket numbers, desk prices and bands, recent tickets and rejections |
| Organiser control centre | /staff, /admin | Phase control, rulebook and company profile editing (Rulebook and profiles), black swan, live market, next opening prices, leaderboard, trades, teams and passwords, portfolio cards, news and the confidential news key, rules, assets, black swan set-up, staff accounts, audit log, Excel export |
| Market board | /board | Projector: prices, changes, circuit bands, countdown, black swan takeover, latest trade, ticker, leaderboard when switched on, winner at the end |
| Rulebook | /rules | Everyone, no sign-in: the Finals rulebook, linked from the home page, the team dashboard and the broker desk. The organiser edits it under Rulebook and profiles |

## How the model is replicated

| Workbook | Website |
| --- | --- |
| Desk sheets, column AB: 13 checks in a fixed order | Same order and the same reasons, with 1 difference you chose: either equity desk registers all 6 stocks (switch under Prices and rules, before the start; the workbook proof runs with it off). Reasons: slip incomplete, buyer or seller not on the list, same team, unknown asset, wrong desk, quantity, price above 0, at most 2 decimals, circuit band, seller lots, buyer cash, position limit |
| Trade value = ROUND(lots × price × units per lot, 2) | Same, in exact decimal arithmetic. Prices are typed per quote unit, as on the slip |
| Circuit band = ROUND(base × (1 ± band), 2), base = phase opening (or the price after a black swan) | Same. The band is 15% and editable; the moving band (last traded price) is also available |
| Last traded price = price of the latest valid trade of at least the minimum value | Same; the minimum is editable (0 by default) |
| Black swan: reference = ROUND(opening × (1 + impact), 2); hit assets restart from it; slips after the cut-off use the new band | Same, with a separate impact for each of the 10 assets. The website records the last ticket of each desk at the moment of firing |
| Next opening = ROUND(reference × (1 + news weight × news effect + trading weight × trading move), 2) | Same; weights editable (50% and 50%). The organiser reviews, can override any asset and then publishes |
| Position limit = ROUNDDOWN(35% × all lots of the asset, 0) | Same: 270, 323, 207, 203, 87, 125, 21, 23, 45, 24 lots |
| Value = cash + lots × ROUND(price × units per lot, 2) at the last traded prices | Same value. Ranking by value rounded to 2 decimals. A tie goes to the higher value after the previous phase, then to the earlier last registered trade in the current phase; teams still level stay tied until the organisers record an order (Live control, leaderboard) |
| Fairness Check sheet | Shown on the News page for the news effects as they stand |

**Proof.** 3 scenarios with 380 to 550 slips each (rejections of every kind, cancellations, black swans in all 3 phases, band edges, the moving band, a price-setting minimum, other weights, a 30% limit and price overrides) were typed into copies of the workbook and recalculated in LibreOffice. The engine gives the same result in 12,376 cell checks: every slip status, value, band and price effect, every Phase Prices cell, every team's lots and cash after each phase, the leaderboard values and ranks and the Fairness Check. Run `npm run test:engine`.

**Full run.** `npm run test:e2e` runs a whole competition on PostgreSQL: sign in and lockout, every rejection, duplicate protection, 90 slips from 3 brokers at the same moment, a price correction, both black swans, 3 phase closes and publications, the final ranking recomputed independently from the raw tables, a confidentiality scan of every team, broker and board response, and the audit log, then a reset and a fresh start of the real competition.

## Decisions approved on 26 November 2026

1. **News.** The site uses the final News Pack: its unnamed stories and the news effects of its organiser pages. The workbook's own News sheet can still be loaded before the start, under News.

**Content pack (29 November 2026).** The 6 companies now carry Delhi names (Dilliance Industries, InfoBhai Systems, Hindustan Funilever, Dhoop Pharmaceuticals, Larsen and Tubelight, Mehnga and Mehnga Motors) with a profile each, and the News Pack holds the 23 sector, policy and political stories of the Organiser Reference Key with their real one-day moves as news effects. The black swans are also new: Phase 2 is a vote in Europe to leave a trading bloc (24 June 2016) and Phase 3 is the first vaccine result of the pandemic (9 and 10 November 2020). Each moves all 10 assets, commodities included, by their own real moves that day, and the team, board and organiser screens show every asset's impact. A database made earlier is upgraded by itself the first time the new version runs, but only while the competition is in set-up. Portfolio cards and rules are not changed by this upgrade.

**Tie rule (30 November 2026).** Teams with exactly the same value are ordered by (1) the higher value after the previous phase (for the final ranking, after Phase 2 at the Phase 3 opening prices), then (2) the earlier last registered trade in the current phase (Phase 3 for the final ranking). Teams still level, or any of them with no trade in that phase, share a rank and show as tied until the organiser saves an order under Live control, leaderboard. The board names no winner while 1st place is tied. The rulebook line is replaced by itself on the live site the first time this version runs, if it is still worded as before.
2. **Invalid slips are never registered.** A slip that spends more cash than the buyer holds (checked across all 3 desks), sells lots the seller does not own, breaks the circuit band or the position limit is refused and the broker sees the exact reason. Nothing changes for either team.
3. **No reversals.** A registered trade is final. Brokers check every slip on screen before they register it.
4. **Prices are published by the organiser.** The next phase opens only after the organiser reviews the suggested prices, overrides any if needed, and publishes.
5. **Black swans.** The cut-off tickets are recorded automatically when the organiser fires. The name, read-aloud text and real event can be edited at any time on the News page or on Prices and rules. The impacts can be edited until the black swan is armed.
6. **No pending state.** A slip is registered or refused the moment the broker presses Register trade.

## Adding and deleting teams

Under Teams and portfolios:

- **Before the competition starts**: add as many teams as you need, give each a portfolio card, rename them and delete any. Position limits follow the cards of the teams in the competition.
- **During the competition**: a new team needs a free portfolio card (add 1 with "Add a portfolio card", as a copy of an existing card or filled in by hand). It joins the phase in play straight away with that card's cash and lots, and its return is measured against the card's value at the Phase 1 opening prices. A team with no trades can be deleted; its cash and lots leave the market. A team that has traded cannot be deleted, because its trades belong to the other teams too: untick "In the competition" to remove it. It is signed out, cannot sign in, brokers cannot register its slips and it leaves the ranking. Tick the box again to bring it back.
- Position limits are fixed when the competition starts, so adding or deleting a team later never moves them.
- Every addition, deletion and removal is in the audit log.

## Practice run and reset

Run a full practice with volunteers, then press Reset competition at the bottom of the Control centre and type RESET. Every trade, rejected slip, price and position is cleared, all phases and black swans return to not started, all news returns to draft and every team restarts from its portfolio card. Teams are signed out. Team names, portfolio cards and staff accounts stay, and the audit log keeps a full copy of the practice run.

2 options:
- **Give every team a new password** (on by default), so practice logins stop working. New passwords appear under Teams and portfolios.
- **Put back the original News Pack, black swan cards and rules**, if you want to undo edits made during the practice.

## Running a phase

1. Control centre: Release news. Then Start trading. The countdown is a guide; trading never stops by itself.
2. Brokers register slips. Every screen updates within 2 seconds.
3. Black swan (Phases 2 and 3): press Step 1 to stop the desks and read the card aloud, then Step 2 to fire. Then Resume trading.
4. Close trading, Compute next prices, check the table, override if needed, then Publish.
5. After Phase 3, Publish shows the final ranking and the winner everywhere. Download results (Excel) keeps every trade, rejection, price and position.

## Publishing on Vercel

Everything is done in the browser. You need 2 free accounts: GitHub and Vercel. Vercel creates the Supabase database for you.

1. **GitHub.** Create a new private repository. On its page choose "uploading an existing file" and drag in everything inside this folder (81 files, under the 100-file limit of a browser upload), so that package.json sits at the top level of the repository. Commit.
2. **Vercel project.** Sign in to vercel.com with GitHub, choose Add New, then Project, and import the repository. Before pressing Deploy, open Environment Variables and add 1 variable: `SETUP_KEY`, a secret of at least 12 characters known only to you. Press Deploy.
3. **Database.** In the Vercel project, open Storage, create a Supabase database (choose the free plan and the Mumbai region if offered) and connect it to this project. Vercel adds the database and real-time settings by itself.
4. **Redeploy.** Open Deployments, choose the latest one and Redeploy, so the site picks up the new settings.
5. **Set up.** Open your site address followed by /setup. Enter the set-up key, choose the organiser username and password and, if you like, 1 broker password for the 3 desks. The page creates the tables, loads the 10 assets, 15 portfolio cards, the News Pack and both black swans, and shows the broker and team passwords once. Print or save them. The page works only once.
6. **Practice run, then reset.** See "Practice run and reset" above.

The site runs its server functions in Mumbai (`vercel.json`), next to a Mumbai database. Supabase pauses a free project after 7 days without activity; open the site or the Supabase dashboard during event week, or resume the project from the dashboard if it pauses.

**Running on your own computer instead** (optional, needs Node.js 22 or later): put `DATABASE_URL` in a `.env` file, then run `npm install`, `npm run db:setup` and `npm run dev`.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Local site on port 3000 |
| `npm run db:setup` | Creates the tables and loads the Finals data from your computer (the /setup page does the same on Vercel) |
| `npm run db:seed -- --force` | Deletes this site's tables and loads everything again |
| `npm run test:engine` | Engine against the workbook |
| `npm run test:e2e` | Full competition on a test database (DATABASE_URL must point to an empty test database) |
| `npm run build` | Production build |
