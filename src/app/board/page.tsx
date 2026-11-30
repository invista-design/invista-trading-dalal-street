"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { clock, useCountdown, useLive } from "@/lib/client";
import { formatINR, formatNum, formatPct, formatTime } from "@/lib/format";
import { Change, Flash, LiveDot, MarketRow, PHASE_STATUS, Pill, SwanInfo, Ticker, TickerItem, cx, swanMood } from "@/components/ui";

interface BoardData {
  version: number;
  eventName: string;
  competitionStatus: string;
  tradingLocked: boolean;
  circuitPct: string;
  circuitBase: number;
  phase: { no: number; status: string; secondsLeft: number | null };
  swan: SwanInfo | null;
  assets: (MarketRow & { desk: string })[];
  ticker: (TickerItem & { ticket: string; at: string })[];
  leaderboard: { rank: number; tied?: boolean; name: string; value: string; profit: string; change: string }[] | null;
}

function SwanTakeover({ swan }: { swan: SwanInfo | null }) {
  const [show, setShow] = useState(false);
  const last = useRef<string | null>(null);
  useEffect(() => {
    const id = swan ? `${swan.phase}-${swan.firedAt}` : null;
    if (id && id !== last.current) {
      if (last.current !== null || Date.now() - new Date(swan!.firedAt).getTime() < 60000) {
        setShow(true);
        const t = setTimeout(() => setShow(false), 25000);
        last.current = id;
        return () => clearTimeout(t);
      }
      last.current = id;
    }
  }, [swan]);
  if (!swan || !show) return null;
  const m = swanMood(swan);
  const ink = m.mood === "mixed" ? "text-warn" : m.mood === "down" ? "text-down" : "text-up";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-night/95 p-10" onClick={() => setShow(false)}>
      <div className={cx("swan-in w-full max-w-6xl rounded-3xl border-4 p-12 text-center", m.mood === "mixed" ? "border-warn bg-warn/10" : m.mood === "down" ? "border-down bg-down/10" : "border-up bg-up/10")}>
        <div className={cx("swan-pulse text-2xl font-semibold", ink)}>Black swan event</div>
        <h2 className="font-display mt-4 text-8xl text-gold-soft">{swan.name}</h2>
        <p className={cx("mt-6 text-6xl font-bold", ink)}>{m.headline}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {swan.hits.map((h) => (
            <span key={h.assetId} className={cx("rounded-lg border px-4 py-2 text-2xl font-semibold", Number(h.impact) < 0 ? "border-down/60 text-down" : "border-up/60 text-up")}>
              {h.name} {formatPct(h.impact)}
            </span>
          ))}
        </div>
        <p className="mt-6 text-2xl text-muted">Assets not listed are unchanged.</p>
      </div>
    </div>
  );
}

export default function Board() {
  const { data, error, connected } = useLive<BoardData>("/api/board");
  const left = useCountdown(data?.phase.secondsLeft, data?.phase.status === "trading_active");
  if (!data) return <main className="p-10 text-2xl text-muted">{error ?? "Loading the market"}</main>;
  const finished = data.competitionStatus === "finished";
  const stocks = data.assets.filter((a) => a.desk !== "C");
  const commodities = data.assets.filter((a) => a.desk === "C");
  const latest = data.ticker[0];
  const lb = data.leaderboard;

  const Row = ({ a }: { a: BoardData["assets"][number] }) => {
    const ch = Number(a.change);
    return (
      <tr className="border-b border-rule/60">
        <td className="py-3 pr-4">
          <div className="text-2xl font-semibold">{a.name}</div>
          <div className="text-sm text-muted">{a.quoteUnit}</div>
        </td>
        <td className="py-3 pr-4 text-right">
          <Flash value={a.lastTraded} className="num text-4xl font-bold">
            {formatNum(a.lastTraded)}
          </Flash>
        </td>
        <td className={cx("num py-3 pr-4 text-right text-2xl font-semibold", ch > 0 ? "text-up" : ch < 0 ? "text-down" : "text-muted")}>{formatPct(ch)}</td>
        <td className="num py-3 pr-4 text-right text-xl text-muted">{formatNum(a.opening)}</td>
        {!finished && <td className="num py-3 pr-4 text-right text-base whitespace-nowrap text-muted">{a.low ? `${formatNum(a.low)} to ${formatNum(a.high)}` : ""}</td>}
        <td className="num py-3 pr-4 text-right text-xl">{a.trades}</td>
        <td className="num py-3 pr-4 text-right text-xl">{a.lots}</td>
        <td className="py-3">
          <Pill tone={a.hitBySwan ? (a.status.includes("+") ? "up" : "down") : a.status.startsWith("At upper") ? "up" : a.status.startsWith("At lower") ? "down" : "plain"}>{a.status}</Pill>
        </td>
      </tr>
    );
  };
  const cols = (
    <colgroup>
      <col className="w-[26%]" />
      <col className="w-[16%]" />
      <col className="w-[10%]" />
      <col className="w-[13%]" />
      {!finished && <col className="w-[16%]" />}
      <col className="w-[6%]" />
      <col className="w-[6%]" />
      <col />
    </colgroup>
  );
  const head = (
    <tr className="text-left text-sm text-muted">
      <th className="pb-2 font-normal">Asset</th>
      <th className="pb-2 pr-4 text-right font-normal">{finished ? "Final price" : "Last traded price"}</th>
      <th className="pb-2 pr-4 text-right font-normal">Change</th>
      <th className="pb-2 pr-4 text-right font-normal">Phase opening</th>
      {!finished && <th className="pb-2 pr-4 text-right font-normal">Circuit band</th>}
      <th className="pb-2 pr-4 text-right font-normal">Trades</th>
      <th className="pb-2 pr-4 text-right font-normal">Lots</th>
      <th className="pb-2 font-normal">Status</th>
    </tr>
  );

  return (
    <div className="flex min-h-screen flex-col">
      <SwanTakeover swan={data.swan} />
      <header className="flex items-center gap-6 border-b-2 border-gold/50 bg-navy px-8 py-4">
        <Image src="/invista-logo.png" alt="InVista" width={84} height={84} priority />
        <div>
          <h1 className="font-display text-5xl leading-none text-gold-soft">{data.eventName}</h1>
          <p className="mt-2 text-lg text-muted">
            {finished
              ? "Final prices"
              : `Circuit breaker ${formatPct(data.circuitPct, 0, false)} of the ${data.circuitBase === 1 ? "reference price" : "last traded price"}. Slips outside the band are rejected.`}
          </p>
        </div>
        <div className="ml-auto text-right">
          {data.competitionStatus === "setup" ? (
            <div className="text-3xl font-semibold">Starting soon</div>
          ) : finished ? (
            <div className="font-display text-5xl text-gold-soft">Final results</div>
          ) : (
            <>
              <div className="text-3xl font-semibold">
                Phase {data.phase.no} <span className="text-muted">|</span> {PHASE_STATUS[data.phase.status]}
              </div>
              {left !== null && ["trading_active", "trading_paused", "black_swan_triggered"].includes(data.phase.status) && (
                <div className={cx("num text-6xl font-bold", left === 0 ? "text-down" : left < 60 ? "text-warn" : "text-ink")}>{left === 0 ? "Time up" : clock(left)}</div>
              )}
            </>
          )}
          <div className="mt-1 flex justify-end">
            <LiveDot connected={connected} />
          </div>
        </div>
      </header>

      {data.swan && !finished && (
        <div className={cx("px-8 py-3 text-xl", { mixed: "bg-warn/15 text-warn", down: "bg-down/15 text-down", up: "bg-up/15 text-up" }[swanMood(data.swan).mood])}>
          Black swan: {data.swan.name}. {swanMood(data.swan).summary} Fired at {formatTime(data.swan.firedAt)}.
        </div>
      )}
      {data.tradingLocked && <div className="bg-warn/15 px-8 py-3 text-xl text-warn">Transactions are locked by the organisers.</div>}

      <main className={cx("grid flex-1 gap-8 px-8 py-6", lb ? "xl:grid-cols-[minmax(0,1fr)_26rem]" : "")}>
        <div className="space-y-8 overflow-x-auto">
          <section>
            <h2 className="font-display mb-2 text-3xl text-gold-soft">Stocks</h2>
            <table className="w-full table-fixed">
              {cols}
              <thead>{head}</thead>
              <tbody>
                {stocks.map((a) => (
                  <Row key={a.id} a={a} />
                ))}
              </tbody>
            </table>
          </section>
          <section>
            <h2 className="font-display mb-2 text-3xl text-gold-soft">Commodities</h2>
            <table className="w-full table-fixed">
              {cols}
              <thead>{head}</thead>
              <tbody>
                {commodities.map((a) => (
                  <Row key={a.id} a={a} />
                ))}
              </tbody>
            </table>
          </section>
        </div>
        {lb && (
          <aside className="rounded-xl border border-gold/50 bg-navy p-5">
            <h2 className="font-display text-3xl text-gold-soft">{finished ? "Final ranking" : "Leaderboard"}</h2>
            {finished && lb[0] && !lb[0].tied && (
              <div className="mt-3 rounded-lg bg-gold/15 p-4">
                <div className="text-sm text-muted">Winner</div>
                <div className="font-display text-4xl text-gold-soft">{lb[0].name}</div>
                <div className="num mt-1 text-xl">{formatINR(lb[0].value)}</div>
              </div>
            )}
            {finished && lb[0]?.tied && (
              <div className="mt-3 rounded-lg bg-gold/15 p-4">
                <div className="text-sm text-muted">Tie for 1st place: the organisers decide</div>
                <div className="font-display text-3xl text-gold-soft">{lb.filter((r) => r.rank === 1).map((r) => r.name).join(" and ")}</div>
                <div className="num mt-1 text-xl">{formatINR(lb[0].value)}</div>
              </div>
            )}
            <ol className="mt-4 space-y-1.5">
              {lb.map((r) => (
                <li key={r.name} className="flex items-baseline gap-3 text-lg">
                  <span className="num w-7 text-right text-muted">{r.rank}</span>
                  <span className="truncate">
                    {r.name}
                    {r.tied && <span className="ml-2 text-sm text-warn">tied</span>}
                  </span>
                  <span className="num ml-auto">{formatINR(r.value, 0)}</span>
                  <span className="w-20 text-right text-base">
                    <Change value={r.change} />
                  </span>
                </li>
              ))}
            </ol>
          </aside>
        )}
      </main>

      <footer className="border-t-2 border-gold/50 bg-navy">
        {latest && (
          <div className="flex items-center gap-4 border-b border-rule px-8 py-2 text-lg">
            <span className="text-muted">Latest trade</span>
            <span className="num font-semibold">
              {latest.buyer ? `${latest.buyer} bought ${latest.lots} lots of ${latest.asset} from ${latest.seller}` : `${latest.lots} lots of ${latest.asset}`} at {formatINR(latest.price)}
            </span>
            <span className="num ml-auto text-muted">
              {latest.ticket} | {formatTime(latest.at)}
            </span>
          </div>
        )}
        <div className="text-xl">
          <Ticker items={data.ticker} />
        </div>
      </footer>
    </div>
  );
}
