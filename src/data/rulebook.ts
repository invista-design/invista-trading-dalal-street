// Default text of the Round 2 (Finals) participant rulebook. The organiser can edit it on the website
// (Rulebook and profiles); this text is loaded once and can be put back from the same screen.
// Format: "# " section, "## " subsection, "- " bullet, "| a | b |" table row, "**bold**", blank line between paragraphs.

export const RULEBOOK_TITLE = "Participant rulebook: Round 2, the Finals";

export const RULEBOOK_BODY = `Market Mayhem · Dalal Street Challenge is organised by InVista - The Investment Club, International Management Institute, New Delhi. These rules govern Round 2, the Finals. Every team is responsible for knowing and following them.

# 1. Competition overview

- The Finals are played by the teams that qualified from Round 1. Each finalist team receives 1 of 15 portfolio cards.
- Every portfolio card is worth exactly ₹10,00,000.00 at Phase 1 opening prices: cash plus holdings in 3 stocks and 2 commodities. All cards are balanced so that no team starts with an advantage. No real money is used.
- Teams trade 10 assets: 6 companies and 4 commodities. The companies carry Delhi-flavoured names but each is modelled on a real Indian business. Their profiles are on the Companies tab of the team dashboard.
- Teams trade with each other, not with the organisers. Every trade needs a buying team and a selling team that agree on the asset, the number of lots and the price. Every trade is registered by a broker.
- The Finals have 3 phases. Each phase opens with news. In Phases 2 and 3, a black swan event hits the market during trading.
- The team with the highest portfolio value after the final prices of Phase 3 are published wins.

# 2. The 10 assets, desks and lots

There are 3 broker desks. Either equity desk registers all 6 stocks. The Commodity Desk registers the 4 commodities.

| Asset | Desk | Price quoted in | 1 lot is |
| Dilliance Industries | Equity Desk A or B | ₹ per share | 1 share |
| InfoBhai Systems | Equity Desk A or B | ₹ per share | 1 share |
| Hindustan Funilever | Equity Desk A or B | ₹ per share | 1 share |
| Dhoop Pharmaceuticals | Equity Desk A or B | ₹ per share | 1 share |
| Larsen and Tubelight | Equity Desk A or B | ₹ per share | 1 share |
| Mehnga and Mehnga Motors | Equity Desk A or B | ₹ per share | 1 share |
| Gold | Commodity Desk | ₹ per 10 grams | 1 gram |
| Silver | Commodity Desk | ₹ per kilogram | 100 grams |
| Crude Oil | Commodity Desk | ₹ per barrel | 1 barrel |
| Copper | Commodity Desk | ₹ per kilogram | 10 kilograms |

- Prices are always written per quote unit, exactly as shown on the market board, for example ₹ per 10 grams for gold.
- The price of 1 lot is the price multiplied by the size of the lot, rounded to 2 decimals. For gold at ₹1,45,000.00 per 10 grams, 1 lot (1 gram) costs ₹14,500.00.

# 3. Teams and login

- On the day, the organisers give each team its portfolio card and a 3-character team code. A team signs in to the website with its team name and this code. The letter in the code is not case-sensitive.
- Teams must keep their code private. After 5 wrong codes, the team's sign-in is paused for 5 minutes.
- The team dashboard shows the team's own portfolio, cash, holdings, average buying price of each asset, trades, news, company profiles and, after each phase, how that phase changed the portfolio. No team can see another team's holdings, cash or trades.
- Any member of the team may use the team's account on any number of devices.

# 4. Phase procedure

- At the start of each phase, the organisers release the news on the website. Every team screen shows a popup with a link to the news. Teams should read the news before they trade.
- The organisers then open trading. The organisers announce the length of each phase. The website and the market board show a countdown. Trading stays open until the organisers close it.
- The organisers may pause, resume or extend trading at any time, for example to handle a black swan or a technical problem. No slip is registered while trading is paused.
- When the organisers close trading, the desks stop and no further slip is registered in that phase.
- The organisers then compute the opening prices of the next phase, check them and publish them. The next phase opens only after publication.
- After publication, each team's dashboard shows how the phase changed its portfolio, in total and asset by asset.

# 5. How to trade

## 5.1 Agree the deal

- Find a team that wants the other side of your trade. Agree the asset, the number of lots and the price per quote unit.
- Any team may trade with any other team. A team may not trade with itself.

## 5.2 Fill the slips

- Each trade needs 1 buyer slip and 1 seller slip. Both teams fill both slips with the same details: buyer name, seller name, the asset, the number of lots and the price per unit in ₹.
- Lots must be a whole number above 0. The price must be above 0 with at most 2 decimals.
- Both teams sign both slips.
- 1 pair of slips covers 1 asset. A team that wants to trade 2 assets needs 2 pairs of slips.

## 5.3 Register the trade at the desk

- Both teams take the slips together to a broker who registers the asset: either equity desk for a stock and the Commodity Desk for a commodity.
- The broker enters the trade, checks it on screen with both teams and registers it once. The broker writes the ticket number on the slips, for example A1-005 for the 5th ticket of Equity Desk A in Phase 1.
- The trade happens at the moment of registration. The buyer's cash falls and its lots rise; the seller's cash rises and its lots fall. Both teams receive a notification on their dashboard and the trade appears in their trade history.
- Trade value = lots × price × size of 1 lot, rounded to 2 decimals. Example: 10 lots of Dilliance Industries at ₹1,350.50 cost ₹13,505.00. No brokerage, taxes, interest or dividends apply.
- A registered trade is final. It cannot be cancelled or reversed. Check every detail on the broker's screen before the broker registers it.
- Deals made without registered slips do not count.

## 5.4 Minimum number of trades

- It is compulsory for every team to take part in at least 3 registered trades in each phase, as the buyer or the seller. Refused slips do not count.

# 6. When a slip is refused

The website checks every slip in this order. If a check fails, the trade is not registered, nothing changes for either team and the broker tells both teams the exact reason. The teams may correct the slip and come back.

- The slip is incomplete.
- The buyer or the seller is not a team in the competition.
- The buyer and the seller are the same team.
- The asset is not 1 of the 10 assets.
- The slip was taken to the wrong desk: a stock to the Commodity Desk or a commodity to an equity desk.
- The number of lots is not a whole number above 0.
- The price is not above 0.
- The price has more than 2 decimals.
- The price is outside the circuit band of the asset.
- The seller does not hold enough lots of the asset.
- The buyer does not have enough cash. Cash is checked across all 3 desks, so a trade registered at another desk a moment earlier counts.
- The buyer would hold more than the position limit of the asset.

Slips are also refused while trading is closed or paused. If the same trade between the same 2 teams was registered in the last 2 minutes, the broker asks both teams to confirm that it is a separate deal before registering it.

# 7. Price limits and holding limits

## 7.1 Circuit band

- Every trade must be priced within 15% above or below the reference price of the asset. The reference price is the opening price of the phase or the new price set by a black swan.
- The band is rounded to 2 decimals. Example: with a reference price of ₹1,311.00, trades are allowed from ₹1,114.35 to ₹1,507.65.
- The market board and the team dashboard show the band of every asset.

## 7.2 No short selling

- A team may sell only the lots it holds. Cash can never fall below ₹0.

## 7.3 Position limit

- No team may hold more than 35% of all the lots of an asset in the competition, rounded down to whole lots.
- The limit of each asset is printed on the portfolio card as "Most lots you may hold" and shown on the dashboard. The limits are fixed when the competition starts.

# 8. Market prices, news and opening prices

- The last traded price of an asset is the price of its latest registered trade. It is the asset's market price. Portfolios are valued at it.
- The news does not name any company. Teams must work out which assets each item affects, in which direction and by how much, using the news, the company profiles, the charts and their own judgement.
- At the end of each phase, the opening price of every asset for the next phase is computed as:
- Next opening price = reference price × (1 + 50% × news effect + 50% × trading move), rounded to 2 decimals.
- Trading move = last traded price ÷ reference price - 1. If an asset was not traded in the phase, its trading move is 0%.
- The news effect of each asset is set by the organisers before the competition and is not shown to teams.
- The organisers review the computed prices before publishing them. They may change a computed price only to correct an error. Every change is recorded.

# 9. Black swan events

- During trading in Phases 2 and 3, the organisers stop all desks and read out a black swan event.
- When the organisers fire the black swan, the reference price of each affected asset changes at once by that asset's impact. Stocks and commodities can both be affected by different amounts. Some may rise while others fall.
- The new price becomes each affected asset's reference price and last traded price. Its circuit band moves to centre on it.
- The market board and every team dashboard show the event and the impact on every asset.
- Trades registered before the desks stopped stand at their prices. Slips that were not registered must be checked again against the new bands when trading resumes.

# 10. Portfolio value, leaderboard and final ranking

- Portfolio value = cash + the lots of every asset × the price of 1 lot at the last traded price.
- The organisers decide when the leaderboard is shown to teams and on the market board.
- The final ranking uses portfolio values at the final prices published after Phase 3. The winner is announced on the market board.
- If 2 or more teams have exactly the same portfolio value, the tie is broken in this order:
- **Step 1.** The team with the higher portfolio value after the previous phase ranks higher. For the final ranking, this is the value after Phase 2, at the Phase 3 opening prices.
- **Step 2.** If they are still equal, the team whose last registered trade in the current phase was registered earlier ranks higher. For the final ranking, this is Phase 3.
- **Step 3.** If they are still equal, or if any of them made no registered trade in that phase, the organisers decide the order. Until they do, the website shows those teams as tied.
- Any query about a trade, a price or a result must be raised at the organisers' desk within 10 minutes of the leaderboard being displayed.

# 11. Fair play

- Teams must not share their team code, sign in to another team's account or try to interfere with the website.
- Teams may negotiate with any team, but every trade must be a genuine deal. Trades arranged between teams to move a price or to pass value from 1 team to another are not allowed.
- Teams must not change a slip after the other team has signed it, sign for another team or bring a slip to a broker without the other team.
- Teams must follow the instructions of the brokers and the organisers.
- The organisers may remove a team that breaks these rules. A removed team cannot trade and is left out of the ranking. Its registered trades remain in force for the other teams.

# 12. Conduct

- All participants must treat other teams, the brokers and the organising team with respect.
- Teams must use their own devices to follow the dashboard. Bringing fully charged laptops or phones is recommended.
- All questions about the competition or its results must be raised with the organising team, not with other teams.

# 13. Final authority

- The organisers may correct an error in a price or a result. Every correction is recorded and announced to all teams.
- The decision of InVista - The Investment Club remains final on all matters relating to the competition.`;


/** Changes made to the rulebook when both equity desks began to register all 6 stocks (content version 5). */
export const SHARED_DESK_EDITS: [string, string][] = [
  [
    "Each asset is traded at 1 of 3 broker desks. A slip must go to the desk of its asset.",
    "There are 3 broker desks. Either equity desk registers all 6 stocks. The Commodity Desk registers the 4 commodities."
  ],
  [
    "| Dilliance Industries | Equity Desk A |",
    "| Dilliance Industries | Equity Desk A or B |"
  ],
  [
    "| InfoBhai Systems | Equity Desk A |",
    "| InfoBhai Systems | Equity Desk A or B |"
  ],
  [
    "| Hindustan Funilever | Equity Desk A |",
    "| Hindustan Funilever | Equity Desk A or B |"
  ],
  [
    "| Dhoop Pharmaceuticals | Equity Desk B |",
    "| Dhoop Pharmaceuticals | Equity Desk A or B |"
  ],
  [
    "| Larsen and Tubelight | Equity Desk B |",
    "| Larsen and Tubelight | Equity Desk A or B |"
  ],
  [
    "| Mehnga and Mehnga Motors | Equity Desk B |",
    "| Mehnga and Mehnga Motors | Equity Desk A or B |"
  ],
  [
    "- Both teams take the slips together to the broker of the asset's desk.",
    "- Both teams take the slips together to a broker who registers the asset: either equity desk for a stock and the Commodity Desk for a commodity."
  ],
  [
    "- The slip was taken to the wrong desk.",
    "- The slip was taken to the wrong desk: a stock to the Commodity Desk or a commodity to an equity desk."
  ]
];


/** Changes made to the rulebook when the tie rule changed (content version 6). */
export const TIE_RULE_EDITS: [string, string][] = [
  [
    "- If 2 teams have exactly the same portfolio value, the team with the lower portfolio number ranks higher.",
    `- If 2 or more teams have exactly the same portfolio value, the tie is broken in this order:
- **Step 1.** The team with the higher portfolio value after the previous phase ranks higher. For the final ranking, this is the value after Phase 2, at the Phase 3 opening prices.
- **Step 2.** If they are still equal, the team whose last registered trade in the current phase was registered earlier ranks higher. For the final ranking, this is Phase 3.
- **Step 3.** If they are still equal, or if any of them made no registered trade in that phase, the organisers decide the order. Until they do, the website shows those teams as tied.`
  ]
];
