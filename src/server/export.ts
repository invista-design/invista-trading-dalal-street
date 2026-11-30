import "server-only";
import ExcelJS from "exceljs";
import { sql } from "./db";
import { loadAssets } from "./market";
import { adminAudit, adminTrades, leaderboard, marketSnapshot } from "./views";

const FONT = { name: "Calibri", size: 11 };
const HEAD = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
const INR = '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00';
const PCT = "0.00%";

function sheet(wb: ExcelJS.Workbook, name: string, columns: { header: string; key: string; width: number; fmt?: string }[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width, style: { font: FONT, numFmt: c.fmt } }));
  for (const r of rows) ws.addRow(r);
  const head = ws.getRow(1);
  head.font = HEAD;
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF14183F" } };
  head.alignment = { vertical: "middle", wrapText: true };
  head.height = 30;
  ws.eachRow((row, i) => {
    if (i > 1) row.font = FONT;
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return ws;
}

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

export async function buildWorkbook(): Promise<Buffer> {
  const snap = await marketSnapshot();
  const lb = await leaderboard(sql, snap.livePrices);
  const assets = await loadAssets(sql);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Market Mayhem · Dalal Street Challenge";
  wb.created = new Date();

  sheet(
    wb,
    snap.finished ? "Final Results" : "Live Results",
    [
      { header: "Rank", key: "rank", width: 7 },
      { header: "Team", key: "name", width: 24 },
      { header: "Portfolio", key: "portfolioNo", width: 10 },
      { header: "Starting value", key: "startValue", width: 16, fmt: INR },
      { header: "After Phase 1 (at Phase 2 opening)", key: "after1", width: 18, fmt: INR },
      { header: "After Phase 2 (at Phase 3 opening)", key: "after2", width: 18, fmt: INR },
      { header: snap.finished ? "Final value" : "Value now", key: "value", width: 16, fmt: INR },
      { header: "Profit or loss", key: "profit", width: 16, fmt: INR },
      { header: "Return", key: "change", width: 10, fmt: PCT },
      { header: "Cash", key: "cash", width: 16, fmt: INR },
      { header: "Holdings", key: "holdings", width: 16, fmt: INR },
      { header: "Valid trades", key: "trades", width: 10 },
      { header: "Tied (organisers decide)", key: "tied", width: 12 },
      { header: "In the competition", key: "active", width: 12 },
    ],
    lb.map((r) => ({
      ...r,
      rank: r.rank || null,
      startValue: num(r.startValue),
      after1: num(r.after1),
      after2: num(r.after2),
      value: num(r.value),
      profit: num(r.profit),
      change: num(r.change),
      cash: num(r.cash),
      holdings: num(r.holdings),
      active: r.active ? "Yes" : "No",
      tied: r.tied ? "Yes" : "",
    })),
  );

  const pa = await sql`select * from phase_assets order by phase, asset_id`;
  const news = await sql`select * from news_effects`;
  sheet(
    wb,
    "Phase Prices",
    [
      { header: "Phase", key: "phase", width: 7 },
      { header: "Asset", key: "asset", width: 22 },
      { header: "Price quoted as", key: "unit", width: 15 },
      { header: "Opening", key: "opening", width: 14, fmt: INR },
      { header: "Black swan impact", key: "impact", width: 12, fmt: PCT },
      { header: "Reference price", key: "reference", width: 14, fmt: INR },
      { header: "Valid trades", key: "trades", width: 9 },
      { header: "Lots traded", key: "lots", width: 9 },
      { header: "Last traded price", key: "running", width: 14, fmt: INR },
      { header: "Trading move", key: "move", width: 11, fmt: "0.0000%" },
      { header: "News effect", key: "news", width: 10, fmt: PCT },
      { header: "Suggested next opening", key: "suggested", width: 15, fmt: INR },
      { header: "Organiser override", key: "confirmed", width: 15, fmt: INR },
      { header: "Next opening used", key: "used", width: 15, fmt: INR },
    ],
    pa.map((r) => {
      const a = assets.find((x) => x.id === r.asset_id)!;
      const e = news.find((x) => x.phase === r.phase && x.asset_id === r.asset_id);
      const ref = num(r.reference);
      return {
        phase: r.phase,
        asset: a.name,
        unit: a.quoteUnit,
        opening: num(r.opening),
        impact: num(r.impact),
        reference: ref,
        trades: r.valid_trades,
        lots: r.lots_traded,
        running: num(r.running),
        move: ref ? Number(r.running) / ref - 1 : null,
        news: num(e?.effect),
        suggested: num(r.suggested_next),
        confirmed: num(r.confirmed_next),
        used: num(r.confirmed_next ?? r.suggested_next),
      };
    }),
  );

  const t = await adminTrades(null);
  sheet(
    wb,
    "Trades",
    [
      { header: "Ticket", key: "ticket", width: 10 },
      { header: "Phase", key: "phase", width: 7 },
      { header: "Time", key: "at", width: 20 },
      { header: "Asset", key: "asset", width: 22 },
      { header: "Buyer", key: "buyer", width: 20 },
      { header: "Seller", key: "seller", width: 20 },
      { header: "Lots", key: "lots", width: 8 },
      { header: "Price per quote unit", key: "price", width: 14, fmt: INR },
      { header: "Trade value", key: "value", width: 15, fmt: INR },
      { header: "Buyer cash after", key: "buyerCashAfter", width: 16, fmt: INR },
      { header: "Seller cash after", key: "sellerCashAfter", width: 16, fmt: INR },
      { header: "After black swan", key: "afterSwan", width: 10 },
      { header: "Sets the price", key: "setsPrice", width: 9 },
      { header: "Status", key: "status", width: 10 },
      { header: "Entered by", key: "by", width: 20 },
      { header: "Reversal reason", key: "reversalReason", width: 30 },
    ],
    t.trades
      .slice()
      .reverse()
      .map((x) => ({
        ...x,
        at: new Date(x.at),
        price: num(x.price),
        value: num(x.value),
        buyerCashAfter: num(x.buyerCashAfter),
        sellerCashAfter: num(x.sellerCashAfter),
        afterSwan: x.afterSwan ? "Yes" : "No",
        setsPrice: x.setsPrice ? "Yes" : "No",
        status: x.status === "reversed" ? "Reversed" : "Executed",
      })),
  ).getColumn("at").numFmt = "dd mmm yyyy hh:mm:ss";

  sheet(
    wb,
    "Rejected Slips",
    [
      { header: "Phase", key: "phase", width: 7 },
      { header: "Desk", key: "desk", width: 6 },
      { header: "Time", key: "at", width: 20 },
      { header: "Asset", key: "asset", width: 22 },
      { header: "Buyer", key: "buyer", width: 20 },
      { header: "Seller", key: "seller", width: 20 },
      { header: "Lots", key: "lots", width: 8 },
      { header: "Price", key: "price", width: 12 },
      { header: "Reason", key: "message", width: 70 },
      { header: "Entered by", key: "by", width: 20 },
    ],
    t.rejected.slice().reverse().map((x) => ({ ...x, at: new Date(x.at) })),
  ).getColumn("at").numFmt = "dd mmm yyyy hh:mm:ss";

  const pos = await sql`select p.*, t.name from phase_positions p join teams t on t.id = p.team_id order by phase, stage desc, t.portfolio_no`;
  sheet(
    wb,
    "Positions",
    [
      { header: "Phase", key: "phase", width: 7 },
      { header: "Stage", key: "stage", width: 8 },
      { header: "Team", key: "name", width: 22 },
      { header: "Cash", key: "cash", width: 16, fmt: INR },
      ...assets.map((a) => ({ header: `${a.name} (lots)`, key: `a${a.id}`, width: 12 })),
    ],
    pos.map((p) => ({
      phase: p.phase,
      stage: p.stage === "start" ? "Start" : "End",
      name: p.name,
      cash: num(p.cash),
      ...Object.fromEntries(assets.map((a) => [`a${a.id}`, (p.lots as Record<string, number>)[String(a.id)] ?? 0])),
    })),
  );

  sheet(
    wb,
    "Price Corrections",
    [
      { header: "Phase", key: "phase", width: 7 },
      { header: "Asset", key: "asset", width: 22 },
      { header: "Old price", key: "oldPrice", width: 14, fmt: INR },
      { header: "New price", key: "newPrice", width: 14, fmt: INR },
      { header: "Reason", key: "reason", width: 40 },
      { header: "By", key: "by", width: 18 },
      { header: "Time", key: "at", width: 20 },
    ],
    t.corrections.map((c) => ({ ...c, oldPrice: num(c.oldPrice), newPrice: num(c.newPrice), at: new Date(c.at) })),
  ).getColumn("at").numFmt = "dd mmm yyyy hh:mm:ss";

  const log = await adminAudit(5000);
  sheet(
    wb,
    "Audit Log",
    [
      { header: "Time", key: "at", width: 20 },
      { header: "By", key: "actor", width: 26 },
      { header: "Action", key: "action", width: 26 },
      { header: "Record", key: "record", width: 16 },
      { header: "Before", key: "before", width: 50 },
      { header: "After", key: "after", width: 50 },
      { header: "Note", key: "note", width: 40 },
    ],
    log.map((l) => ({
      at: new Date(l.at),
      actor: l.actor,
      action: l.action,
      record: [l.entity, l.entityId].filter(Boolean).join(" "),
      before: typeof l.before === "string" ? l.before : l.before ? JSON.stringify(l.before).slice(0, 32000) : "",
      after: l.after ? JSON.stringify(l.after).slice(0, 32000) : "",
      note: l.note ?? "",
    })),
  ).getColumn("at").numFmt = "dd mmm yyyy hh:mm:ss";

  return Buffer.from(await wb.xlsx.writeBuffer());
}
