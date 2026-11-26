"use client";
import { useEffect, useRef, useState } from "react";
import { useLive } from "@/lib/client";
import { formatDateTime, formatINR, formatNum, formatPct, formatTime } from "@/lib/format";
import {
  BlackSwanOverlay,
  Brand,
  Change,
  Flash,
  LiveDot,
  MarketRow,
  MarketTable,
  Money,
  Notice,
  Panel,
  PhaseBadge,
  Pill,
  SignOut,
  Stat,
  SwanInfo,
  cx,
  useToasts,
} from "@/components/ui";

interface TeamData {
  version: number;
  eventName: string;
  competitionStatus: string;
  tradingLocked: boolean;
  circuitPct: string;
  team: { id: number; name: string; portfolioNo: number | null };
  phase: { no: number; status: string; secondsLeft: number | null };
  swan: SwanInfo | null;
  overview: { startValue: string; value: string; cash: string; holdings: string; profit: string; change: string; rank: number | null; teams: number | null };
  holdings: {
    assetId: number;
    name: string;
    desk: string;
    quoteUnit: string;
    lotLabel: string;
    lots: number;
    lotsAtPhaseStart: number;
    price: string;
    lotPrice: string;
    value: string;
    maxLots: number;
    room: number;
  }[];
  market: MarketRow[];
  history: {
    key: string;
    id: string;
    phase: number;
    at: string;
    asset: string;
    side: string;
    lots: number;
    price: string;
    value: string | null;
    counterparty: string;
    cashAfter: string | null;
    status: string;
    note: string;
  }[];
  news: { phase: number; intro: string; items: { id: number; number: number; headline: string; body: string; publishedAt: string }[]; documents: { id: number; filename: string }[] }[];
  leaderboard: { rank: number; name: string; value: string; profit: string; change: string }[] | null;
}

const TABS = ["Portfolio", "Market", "News", "Trades", "Leaderboard"] as const;

export default function TeamPage() {
  const { data, error, connected } = useLive<TeamData>("/api/team");
  const [tab, setTab] = useState<(typeof TABS)[number]>("Portfolio");
  const toasts = useToasts();
  const seen = useRef<Set<string> | null>(null);
  const newsSeen = useRef<number | null>(null);

  useEffect(() => {
    if (!data) return;
    const keys = new Set(data.history.map((h) => h.key + h.status));
    if (seen.current) {
      for (const h of data.history) {
        if (seen.current.has(h.key + h.status)) continue;
        if (h.status === "Executed")
          toasts.push(
            `Trade executed: you ${h.side === "Buy" ? "purchased" : "sold"} ${h.lots} lots of ${h.asset} ${h.side === "Buy" ? "from" : "to"} ${h.counterparty} at ${formatINR(h.price)}.`,
            h.side === "Buy" ? "up" : "down",
          );
        else if (h.status === "Rejected") toasts.push(`Slip rejected: ${h.side === "Buy" ? "buying" : "selling"} ${h.asset}. ${h.note}.`, "down");
      }
    }
    seen.current = keys;
    const n = data.news.reduce((s, p) => s + p.items.length, 0);
    if (newsSeen.current !== null && n > newsSeen.current) toasts.push("New news has been released. Open the News tab.", "plain");
    newsSeen.current = n;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  if (!data) {
    return <main className="p-8 text-muted">{error ?? "Loading your portfolio"}</main>;
  }
  const o = data.overview;
  const profit = Number(o.profit);
  const finished = data.competitionStatus === "finished";

  return (
    <div className="min-h-screen pb-16">
      <Brand
        eventName={data.eventName}
        sub={`${data.team.name}${data.team.portfolioNo ? `, Portfolio ${String(data.team.portfolioNo).padStart(2, "0")}` : ""}`}
        right={
          <>
            {data.competitionStatus === "setup" ? <Pill>Starts soon</Pill> : <PhaseBadge no={data.phase.no} status={data.phase.status} secondsLeft={data.phase.secondsLeft} finished={finished} />}
            <LiveDot connected={connected} />
            <SignOut />
          </>
        }
      />
      <BlackSwanOverlay swan={data.swan} storageKey={`team-${data.team.id}`} />

      <main className="mx-auto max-w-[1500px] space-y-4 px-4 py-4">
        {data.tradingLocked && <Notice tone="warn">The organisers have locked all transactions for now. Brokers cannot register slips.</Notice>}
        <Panel>
          <div className="grid grid-cols-2 gap-5 md:grid-cols-4 lg:grid-cols-7">
            <Stat label="Portfolio value" value={formatINR(o.value)} sub={finished ? "At the final prices" : "At the last traded prices"} />
            <Stat label="Profit or loss" value={`${profit > 0 ? "+" : ""}${formatINR(o.profit)}`} tone={profit > 0.004 ? "up" : profit < -0.004 ? "down" : null} />
            <Stat label="Return" value={formatPct(o.change)} tone={Number(o.change) > 0 ? "up" : Number(o.change) < 0 ? "down" : null} />
            <Stat label="Cash available" value={formatINR(o.cash)} />
            <Stat label="Holdings value" value={formatINR(o.holdings)} />
            <Stat label="Starting value" value={formatINR(o.startValue)} />
            <Stat label="Rank" value={o.rank ? `${o.rank} of ${o.teams}` : "Hidden"} sub={o.rank ? (finished ? "Final" : "Live") : "Shown when the organisers publish it"} />
          </div>
        </Panel>

        <nav className="flex gap-1 overflow-x-auto border-b border-rule" aria-label="Sections">
          {TABS.filter((t) => t !== "Leaderboard" || data.leaderboard).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cx("border-b-2 px-4 py-2 text-sm whitespace-nowrap", tab === t ? "border-gold text-ink" : "border-transparent text-muted hover:text-ink")}
            >
              {t}
              {t === "News" && data.news.length > 0 && <span className="ml-2 rounded-full bg-gold/20 px-1.5 text-xs text-gold-soft">{data.news.reduce((s, p) => s + p.items.length, 0)}</span>}
            </button>
          ))}
        </nav>

        {tab === "Portfolio" && (
          <Panel title="My holdings" action={<span className="text-xs text-muted">Values at the last traded price of each asset</span>}>
            <div className="overflow-x-auto">
              <table className="grid-t">
                <thead>
                  <tr>
                    <th>Asset</th>
                    <th className="hidden md:table-cell">Desk</th>
                    <th className="r">Lots held</th>
                    <th className="r">Change this phase</th>
                    <th className="r">Current price</th>
                    <th className="r">Price per lot</th>
                    <th className="r">Holding value</th>
                    <th className="r">Maximum lots</th>
                    <th className="r">You can still buy</th>
                  </tr>
                </thead>
                <tbody>
                  {data.holdings.map((h) => {
                    const d = h.lots - h.lotsAtPhaseStart;
                    return (
                      <tr key={h.assetId} className={h.lots > 0 ? "bg-gold/[0.06]" : ""}>
                        <td>
                          <div className={cx("font-medium", h.lots === 0 && "text-muted")}>{h.name}</div>
                          <div className="text-xs text-muted">{h.lotLabel}</div>
                        </td>
                        <td className="hidden text-muted md:table-cell">{h.desk}</td>
                        <td className="r font-semibold">
                          <Flash value={String(h.lots)}>{h.lots === 0 ? <span className="text-muted">0</span> : h.lots}</Flash>
                        </td>
                        <td className="r num">{d === 0 ? <span className="text-muted">0</span> : <span className={d > 0 ? "text-up" : "text-down"}>{d > 0 ? `+${d}` : d}</span>}</td>
                        <td className="r num">{formatNum(h.price)}</td>
                        <td className="r num text-muted">{formatNum(h.lotPrice)}</td>
                        <td className="r num">{formatNum(h.value)}</td>
                        <td className="r num text-muted">{h.maxLots}</td>
                        <td className="r num">{h.room === 0 ? <Pill tone="warn">At the limit</Pill> : h.room}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="hidden md:table-cell" />
                    <td colSpan={5} className="pt-3 text-right text-muted">
                      Holdings
                    </td>
                    <td className="r num pt-3 font-semibold">{formatNum(o.holdings)}</td>
                    <td colSpan={2} />
                  </tr>
                  <tr>
                    <td className="hidden md:table-cell" />
                    <td colSpan={5} className="text-right text-muted">
                      Cash
                    </td>
                    <td className="r num font-semibold">{formatNum(o.cash)}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">
              You can buy any of the 10 assets, but you cannot sell lots you do not hold and you cannot hold more than the maximum lots of an asset. Slips must be priced
              within {formatPct(data.circuitPct, 0, false)} of the reference price shown in the Market tab.
            </p>
          </Panel>
        )}

        {tab === "Market" && (
          <Panel title="Market watch" action={<span className="text-xs text-muted">Every registered trade sets the last traded price</span>}>
            <MarketTable rows={data.market} />
          </Panel>
        )}

        {tab === "News" && (
          <div className="space-y-4">
            {data.news.length === 0 && <Notice>The organisers have not released any news yet. It appears here the moment they do.</Notice>}
            {data.news.map((p) => (
              <Panel key={p.phase} title={`Phase ${p.phase} news`} tone={p.phase === data.phase.no ? "gold" : undefined}>
                {p.intro && <p className="mb-4 text-sm text-muted">{p.intro}</p>}
                <ol className="space-y-4">
                  {p.items.map((n) => (
                    <li key={n.id} className="border-l-2 border-gold/60 pl-4">
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <span className="text-sm text-gold-soft">News {n.number}</span>
                        <h3 className="font-semibold">{n.headline}</h3>
                        <span className="text-xs text-muted">{formatDateTime(n.publishedAt)}</span>
                      </div>
                      <p className="mt-1 max-w-[75ch] leading-relaxed">{n.body}</p>
                    </li>
                  ))}
                </ol>
                {p.documents.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {p.documents.map((d) => (
                      <a key={d.id} href={`/api/news-doc/${d.id}`} target="_blank" rel="noreferrer" className="rounded-md border border-rule px-3 py-1.5 text-sm hover:border-gold">
                        Open {d.filename}
                      </a>
                    ))}
                  </div>
                )}
              </Panel>
            ))}
          </div>
        )}

        {tab === "Trades" && (
          <Panel title="Trade history" action={<span className="text-xs text-muted">Every slip that names your team</span>}>
            {data.history.length === 0 ? (
              <p className="text-sm text-muted">No trades yet. Agree a deal with another team, fill the slip and take it to the broker of the desk.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="grid-t">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Phase</th>
                      <th>Time</th>
                      <th>Asset</th>
                      <th>Buy or sell</th>
                      <th className="r">Lots</th>
                      <th className="r">Price</th>
                      <th className="r">Value</th>
                      <th>Other team</th>
                      <th className="r">Cash after</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.history.map((h) => (
                      <tr key={h.key} className={h.status !== "Executed" ? "text-muted" : ""}>
                        <td className="num">{h.id || "-"}</td>
                        <td>{h.phase}</td>
                        <td className="num whitespace-nowrap">{formatTime(h.at)}</td>
                        <td>{h.asset}</td>
                        <td>
                          <Pill tone={h.side === "Buy" ? "up" : "down"}>{h.side}</Pill>
                        </td>
                        <td className="r num">{h.lots}</td>
                        <td className="r num">{formatNum(h.price)}</td>
                        <td className="r">{h.value ? <Money value={h.value} /> : "-"}</td>
                        <td>{h.counterparty}</td>
                        <td className="r">{h.cashAfter ? <Money value={h.cashAfter} /> : "-"}</td>
                        <td>
                          <Pill tone={h.status === "Executed" ? "up" : h.status === "Rejected" ? "down" : "warn"}>{h.status}</Pill>
                          {h.note && <div className="mt-1 text-xs text-muted">{h.note}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        )}

        {tab === "Leaderboard" && data.leaderboard && (
          <Panel title={finished ? "Final ranking" : "Live ranking"}>
            <table className="grid-t">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Team</th>
                  <th className="r">Portfolio value</th>
                  <th className="r">Profit or loss</th>
                  <th className="r">Return</th>
                </tr>
              </thead>
              <tbody>
                {data.leaderboard.map((r) => (
                  <tr key={r.name} className={r.name === data.team.name ? "bg-gold/10" : ""}>
                    <td className="num font-semibold">{r.rank}</td>
                    <td>{r.name}</td>
                    <td className="r">
                      <Money value={r.value} />
                    </td>
                    <td className="r">
                      <Money value={r.profit} signed />
                    </td>
                    <td className="r">
                      <Change value={r.change} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        )}
      </main>
      {toasts.view}
    </div>
  );
}
