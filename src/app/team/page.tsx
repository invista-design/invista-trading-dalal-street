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
  overview: { startValue: string; value: string; cash: string; holdings: string; profit: string; change: string; rank: number | null; rankTied?: boolean; teams: number | null };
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
    avgPrice: string | null;
    cost: string;
    unrealised: string | null;
  }[];
  phaseResults: PhaseResult[];
  profiles: Profile[];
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
  leaderboard: { rank: number; tied?: boolean; name: string; value: string; profit: string; change: string }[] | null;
}

interface PhaseResult {
  phase: number;
  final: boolean;
  swanName: string | null;
  startValue: string;
  startCash: string;
  endValue: string;
  endCash: string;
  change: string;
  changePct: string;
  assets: {
    assetId: number;
    name: string;
    quoteUnit: string;
    startLots: number;
    endLots: number;
    lotsBought: number;
    lotsSold: number;
    openPrice: string;
    nextPrice: string;
    priceChange: string;
    swanImpact: string | null;
    startValue: string;
    endValue: string;
    bought: string;
    sold: string;
    profit: string;
    involved: boolean;
  }[];
}

const TABS = ["Portfolio", "Market", "Companies", "News", "Trades", "Leaderboard"] as const;
type Tab = (typeof TABS)[number];

const tone = (v: string | number) => (Number(v) > 0.004 ? "text-up" : Number(v) < -0.004 ? "text-down" : "text-muted");
const signedINR = (v: string) => `${Number(v) > 0.004 ? "+" : ""}${formatINR(v)}`;

function PhaseResultPanel({ results }: { results: PhaseResult[] }) {
  const [pick, setPick] = useState<number | null>(null);
  const r = results.find((x) => x.phase === pick) ?? results[0];
  const [all, setAll] = useState(false);
  if (!r) return null;
  const nextLabel = r.final ? "Final price" : `Phase ${r.phase + 1} opening`;
  const rows = all ? r.assets : r.assets.filter((a) => a.involved);
  const showSwan = r.assets.some((a) => a.swanImpact !== null);
  const cashLine = Number(r.endCash) - Number(r.startCash);
  return (
    <Panel
      tone="gold"
      title={r.final ? `Phase ${r.phase} and final result` : `How Phase ${r.phase} changed your portfolio`}
      action={
        results.length > 1 ? (
          <div className="flex gap-1">
            {[...results].reverse().map((x) => (
              <button
                key={x.phase}
                onClick={() => setPick(x.phase)}
                className={cx("rounded-md border px-2.5 py-1 text-xs", x.phase === r.phase ? "border-gold text-ink" : "border-rule text-muted hover:text-ink")}
              >
                Phase {x.phase}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
        <Stat label={`Value at Phase ${r.phase} opening`} value={formatINR(r.startValue)} />
        <Stat label={`Value at ${r.final ? "the final prices" : `Phase ${r.phase + 1} opening`}`} value={formatINR(r.endValue)} />
        <Stat label="Total effect" value={signedINR(r.change)} tone={Number(r.change) > 0.004 ? "up" : Number(r.change) < -0.004 ? "down" : null} />
        <Stat label="Return in the phase" value={formatPct(r.changePct)} tone={Number(r.changePct) > 0 ? "up" : Number(r.changePct) < 0 ? "down" : null} />
      </div>
      {r.swanName && <p className="mt-3 text-sm text-muted">Includes the black swan of this phase: {r.swanName}.</p>}
      <div className="mt-4 overflow-x-auto">
        <table className="grid-t">
          <thead>
            <tr>
              <th>Asset</th>
              <th className="r hidden md:table-cell">Lots at start</th>
              <th className="r hidden md:table-cell">Bought</th>
              <th className="r hidden md:table-cell">Sold</th>
              <th className="r">
                <span className="sm:hidden">Lots</span>
                <span className="hidden sm:inline">Lots at end</span>
              </th>
              <th className="r hidden md:table-cell">Phase {r.phase} opening</th>
              <th className="r hidden sm:table-cell">{nextLabel}</th>
              <th className="r">
                <span className="sm:hidden">Price</span>
                <span className="hidden sm:inline">Price change</span>
              </th>
              {showSwan && <th className="r hidden md:table-cell">Black swan</th>}
              <th className="r">
                <span className="sm:hidden">Effect</span>
                <span className="hidden sm:inline">Effect on your portfolio</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.assetId}>
                <td>
                  <div className={cx("font-medium", !a.involved && "text-muted")}>{a.name}</div>
                  <div className="text-xs text-muted">{a.quoteUnit}</div>
                </td>
                <td className="r num hidden md:table-cell">{a.startLots}</td>
                <td className="r num hidden md:table-cell">{a.lotsBought ? <span title={formatINR(a.bought)}>{a.lotsBought}</span> : <span className="text-muted">0</span>}</td>
                <td className="r num hidden md:table-cell">{a.lotsSold ? <span title={formatINR(a.sold)}>{a.lotsSold}</span> : <span className="text-muted">0</span>}</td>
                <td className="r num font-semibold">{a.endLots}</td>
                <td className="r num hidden md:table-cell">{formatNum(a.openPrice)}</td>
                <td className="r num hidden sm:table-cell">{formatNum(a.nextPrice)}</td>
                <td className="r">
                  <Change value={a.priceChange} />
                </td>
                {showSwan && <td className="r num hidden text-muted md:table-cell">{a.swanImpact && Number(a.swanImpact) !== 0 ? formatPct(a.swanImpact) : "-"}</td>}
                <td className={cx("r num font-semibold whitespace-nowrap", tone(a.profit))}>{a.involved ? signedINR(a.profit) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-baseline justify-end gap-4 border-t border-rule px-2.5 pt-3">
        <span className="text-muted">Total effect on your portfolio</span>
        <span className={cx("num font-semibold whitespace-nowrap", tone(r.change))}>{signedINR(r.change)}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span>
          Effect on an asset = value of the lots you held at the end, at the {r.final ? "final price" : "new opening price"}, minus their value at the start, plus money from sales, minus money paid
          for purchases. Cash {cashLine >= 0 ? "rose" : "fell"} by {formatINR(Math.abs(cashLine).toFixed(2))} through trading in this phase.
        </span>
        <button className="underline hover:text-ink" onClick={() => setAll(!all)}>
          {all ? "Show only my assets" : "Show all 10 assets"}
        </button>
      </div>
    </Panel>
  );
}

interface Profile {
  assetId: number;
  what: string;
  moneyLabel: string;
  money: string[];
  moves: string[];
}

function CompanyProfiles({ market, held, profiles }: { market: MarketRow[]; held: Set<number>; profiles: Profile[] }) {
  const groups = [
    { title: "Companies", rows: market.filter((m) => m.id <= 6) },
    { title: "Commodities", rows: market.filter((m) => m.id > 6) },
  ];
  return (
    <div className="space-y-5">
      <p className="max-w-[80ch] text-sm text-muted">
        The 6 companies carry Delhi-flavoured names, but each is modelled on a real Indian business and its profile is accurate. Use these profiles to work out which
        news touches which asset.
      </p>
      {groups.map((g) => (
        <section key={g.title} className="space-y-3">
          <h2 className="font-display text-2xl text-gold-soft">{g.title}</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {g.rows.map((m) => {
              const p = profiles.find((x) => x.assetId === m.id);
              if (!p) return null;
              return (
                <Panel
                  key={m.id}
                  tone={held.has(m.id) ? "gold" : undefined}
                  title={m.name}
                  action={
                    <span className="text-xs text-muted">
                      {m.deskName}, {m.quoteUnit}
                      {held.has(m.id) ? ", you hold it" : ""}
                    </span>
                  }
                >
                  <p className="leading-relaxed">{p.what}</p>
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <h3 className="text-sm font-semibold text-gold-soft">{p.moneyLabel}</h3>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
                        {p.money.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-gold-soft">What moves the price</h3>
                      <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
                        {p.moves.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </Panel>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function NewsAlert({ phase, items, onRead, onClose }: { phase: number; items: { id: number; number: number; headline: string }[]; onRead: () => void; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="News released" className="fixed inset-0 z-50 flex items-center justify-center bg-night/80 p-6" onClick={onClose}>
      <div className="swan-in w-full max-w-lg rounded-2xl border-2 border-gold bg-navy p-7" onClick={(e) => e.stopPropagation()}>
        <div className="text-sm font-semibold text-gold-soft">News released</div>
        <h2 className="font-display mt-2 text-3xl">Phase {phase} news is out</h2>
        <p className="mt-2 text-muted">
          The organisers have released {items.length} new {items.length === 1 ? "item" : "items"}. Read {items.length === 1 ? "it" : "them"} before you trade.
        </p>
        <ul className="mt-4 space-y-1.5">
          {items.slice(0, 6).map((n) => (
            <li key={n.id} className="flex gap-2 text-sm">
              <span className="shrink-0 text-gold-soft">News {n.number}</span>
              <span>{n.headline}</span>
            </li>
          ))}
          {items.length > 6 && <li className="text-sm text-muted">and {items.length - 6} more</li>}
        </ul>
        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href="#news"
            onClick={(e) => {
              e.preventDefault();
              onRead();
            }}
            className="rounded-md bg-gold px-5 py-2.5 font-semibold text-night hover:bg-gold-soft"
          >
            Go to the news page
          </a>
          <button onClick={onClose} className="rounded-md border border-rule px-5 py-2.5 text-muted hover:text-ink">
            Later
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TeamPage() {
  const { data, error, connected } = useLive<TeamData>("/api/team");
  const [tab, setTabState] = useState<Tab>("Portfolio");
  const toasts = useToasts();
  const seen = useRef<Set<string> | null>(null);
  const resultsSeen = useRef<number | null>(null);
  const [alert, setAlert] = useState<{ phase: number; items: { id: number; number: number; headline: string }[] } | null>(null);

  const setTab = (t: Tab) => {
    setTabState(t);
    try {
      history.replaceState(null, "", t === "Portfolio" ? location.pathname : `#${t.toLowerCase()}`);
    } catch {}
  };
  // A link to /team#news (or any tab) opens that tab
  useEffect(() => {
    const open = () => {
      const h = location.hash.slice(1).toLowerCase();
      const t = TABS.find((x) => x.toLowerCase() === h);
      if (t) setTabState(t);
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

  // News popup: every news item a team has not yet been shown opens the popup once
  const seenKey = data ? `team-${data.team.id}-news-seen` : null;
  const markNewsSeen = () => {
    if (!data || !seenKey) return;
    try {
      const ids = data.news.flatMap((p) => p.items.map((i) => i.id));
      localStorage.setItem(seenKey, JSON.stringify(ids));
    } catch {}
    setAlert(null);
  };
  useEffect(() => {
    if (!data || !seenKey) return;
    let seenIds: number[] = [];
    try {
      seenIds = JSON.parse(localStorage.getItem(seenKey) ?? "[]");
    } catch {}
    const fresh = data.news.flatMap((p) => p.items.filter((i) => !seenIds.includes(i.id)).map((i) => ({ ...i, phase: p.phase })));
    if (fresh.length === 0) return;
    const phase = Math.max(...fresh.map((f) => f.phase));
    setAlert({ phase, items: fresh.filter((f) => f.phase === phase).sort((a, b) => a.number - b.number) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, seenKey]);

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
    const done = data.phaseResults.length;
    if (resultsSeen.current !== null && done > resultsSeen.current)
      toasts.push(`Phase ${data.phaseResults[0].phase} result is ready. See how it changed your portfolio on the Portfolio tab.`, "plain");
    resultsSeen.current = done;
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
            <a href="/rules" target="_blank" rel="noreferrer" className="text-sm text-muted hover:text-ink">
              Rulebook
            </a>
            <SignOut />
          </>
        }
      />
      <BlackSwanOverlay swan={data.swan} storageKey={`team-${data.team.id}`} />
      {alert && (
        <NewsAlert
          phase={alert.phase}
          items={alert.items}
          onRead={() => {
            markNewsSeen();
            setTab("News");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          onClose={markNewsSeen}
        />
      )}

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
            <Stat label="Rank" value={o.rank ? `${o.rank} of ${o.teams}` : "Hidden"} sub={o.rank ? (o.rankTied ? "Tied: the organisers decide" : finished ? "Final" : "Live") : "Shown when the organisers publish it"} />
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

        {tab === "Portfolio" && data.phaseResults.length > 0 && <PhaseResultPanel results={data.phaseResults} />}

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
                    <th className="r">Average buying price</th>
                    <th className="r">Current price</th>
                    <th className="r">Price per lot</th>
                    <th className="r">Holding value</th>
                    <th className="r">Profit or loss on holding</th>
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
                        <td className="r num">{h.avgPrice ? formatNum(h.avgPrice) : <span className="text-muted">-</span>}</td>
                        <td className="r num">{formatNum(h.price)}</td>
                        <td className="r num text-muted">{formatNum(h.lotPrice)}</td>
                        <td className="r num">{formatNum(h.value)}</td>
                        <td className={cx("r num whitespace-nowrap", h.unrealised ? tone(h.unrealised) : "text-muted")}>{h.unrealised ? signedINR(h.unrealised) : "-"}</td>
                        <td className="r num text-muted">{h.maxLots}</td>
                        <td className="r num">{h.room === 0 ? <Pill tone="warn">At the limit</Pill> : h.room}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td className="hidden md:table-cell" />
                    <td colSpan={6} className="pt-3 text-right text-muted">
                      Holdings
                    </td>
                    <td className="r num pt-3 font-semibold">{formatNum(o.holdings)}</td>
                    <td colSpan={3} />
                  </tr>
                  <tr>
                    <td className="hidden md:table-cell" />
                    <td colSpan={6} className="text-right text-muted">
                      Cash
                    </td>
                    <td className="r num font-semibold">{formatNum(o.cash)}</td>
                    <td colSpan={3} />
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">
              Average buying price is per quote unit, weighted by cost. Lots on your starting card count at the Phase 1 opening price. A sale does not change the average
              of the lots you keep.
            </p>
            <p className="mt-2 text-xs text-muted">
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

        {tab === "Companies" && <CompanyProfiles market={data.market} profiles={data.profiles} held={new Set(data.holdings.filter((h) => h.lots > 0).map((h) => h.assetId))} />}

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
                    <td className="num font-semibold">
                      {r.rank} {r.tied && <Pill tone="warn">Tied</Pill>}
                    </td>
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
