"use client";
import Image from "next/image";
import Link from "next/link";
import { ReactNode, useEffect, useRef, useState } from "react";
import { formatINR, formatNum, formatPct } from "@/lib/format";
import { api, clock, useCountdown } from "@/lib/client";

export const PHASE_STATUS: Record<string, string> = {
  not_started: "Not started",
  news_released: "News released",
  trading_active: "Trading active",
  trading_paused: "Trading paused",
  black_swan_triggered: "Black swan triggered",
  trading_closed: "Trading closed",
  prices_computed: "Price calculation completed",
  completed: "Completed",
};

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Brand({ eventName, sub, right }: { eventName?: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="border-b border-gold/40 bg-navy/70 backdrop-blur">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-4 px-4 py-3">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/invista-logo.png" alt="InVista, The Investment Club of IMI Delhi" width={44} height={44} priority />
          <div>
            <div className="font-display text-xl leading-none text-gold-soft">{eventName ?? "Market Mayhem · Dalal Street Challenge"}</div>
            {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
          </div>
        </Link>
        <div className="ml-auto flex flex-wrap items-center gap-3">{right}</div>
      </div>
    </header>
  );
}

export function SignOut() {
  return (
    <button
      className="rounded-md border border-rule px-3 py-1.5 text-sm text-muted hover:border-gold hover:text-ink"
      onClick={async () => {
        await api("/api/auth/logout", { json: {} }).catch(() => {});
        window.location.href = "/";
      }}
    >
      Sign out
    </button>
  );
}

export function Panel({ title, action, children, className, tone }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; tone?: "warn" | "gold" }) {
  return (
    <section
      className={cx(
        "rounded-lg border bg-navy/80",
        tone === "warn" ? "border-warn/60" : tone === "gold" ? "border-gold/60" : "border-rule",
        className,
      )}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-rule px-4 py-2.5">
          {title && <h2 className="text-[0.95rem] font-semibold">{title}</h2>}
          <div className="ml-auto flex flex-wrap items-center gap-2">{action}</div>
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "up" | "down" | null }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted">{label}</div>
      <div className={cx("num mt-0.5 truncate text-xl font-semibold", tone === "up" && "text-up", tone === "down" && "text-down")}>{value}</div>
      {sub && <div className="num mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

export function Btn({
  children,
  onClick,
  kind = "default",
  disabled,
  type = "button",
  className,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  kind?: "default" | "primary" | "danger" | "ghost";
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
  title?: string;
}) {
  return (
    <button
      type={type}
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "rounded-md px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        kind === "primary" && "bg-gold text-night hover:bg-gold-soft",
        kind === "danger" && "bg-down/90 text-white hover:bg-down",
        kind === "default" && "border border-rule bg-navy-2 hover:border-gold",
        kind === "ghost" && "text-muted hover:text-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Pill({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "up" | "down" | "warn" | "gold" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        tone === "plain" && "bg-navy-2 text-muted",
        tone === "up" && "bg-up/15 text-up",
        tone === "down" && "bg-down/15 text-down",
        tone === "warn" && "bg-warn/15 text-warn",
        tone === "gold" && "bg-gold/15 text-gold-soft",
      )}
    >
      {children}
    </span>
  );
}

export function Change({ value, decimals = 2 }: { value: string | number | null | undefined; decimals?: number }) {
  const n = Number(value ?? 0);
  return <span className={cx("num", n > 0.0000005 && "text-up", n < -0.0000005 && "text-down", Math.abs(n) <= 0.0000005 && "text-muted")}>{formatPct(n, decimals)}</span>;
}

export function Money({ value, signed, decimals = 2 }: { value: string | number | null | undefined; signed?: boolean; decimals?: 0 | 2 }) {
  if (value === null || value === undefined || value === "") return <span className="text-muted">-</span>;
  const n = Number(value);
  return (
    <span className={cx("num", signed && n > 0.004 && "text-up", signed && n < -0.004 && "text-down")}>
      {signed && n > 0.004 ? "+" : ""}
      {formatINR(n, decimals)}
    </span>
  );
}

export function PhaseBadge({ no, status, secondsLeft, finished }: { no: number; status: string; secondsLeft: number | null; finished?: boolean }) {
  const left = useCountdown(secondsLeft, status === "trading_active");
  if (finished) return <Pill tone="gold">Competition finished</Pill>;
  const tone = status === "trading_active" ? "up" : status === "black_swan_triggered" ? "down" : ["trading_paused"].includes(status) ? "warn" : "plain";
  return (
    <div className="flex items-center gap-2">
      <Pill tone="gold">Phase {no}</Pill>
      <Pill tone={tone}>{PHASE_STATUS[status] ?? status}</Pill>
      {left !== null && ["trading_active", "trading_paused", "black_swan_triggered"].includes(status) && (
        <span className={cx("num rounded-md bg-night px-2 py-0.5 text-sm font-semibold", left === 0 ? "text-down" : left < 60 ? "text-warn" : "text-ink")}>
          {left === 0 ? "Time up" : clock(left)}
        </span>
      )}
    </div>
  );
}

export function LiveDot({ connected }: { connected: "realtime" | "polling" | "offline" }) {
  const label = connected === "offline" ? "Connection lost, retrying" : "Live";
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted" title={connected === "realtime" ? "Pushed updates" : connected === "polling" ? "Checking every 2 seconds" : ""}>
      <span className={cx("h-2 w-2 rounded-full", connected === "offline" ? "bg-down" : "bg-up")} />
      {label}
    </span>
  );
}

/** Flashes a cell green or red when its number changes. */
export function Flash({ value, children, className }: { value: string; children: ReactNode; className?: string }) {
  const prev = useRef(value);
  const [cls, setCls] = useState("");
  useEffect(() => {
    if (prev.current !== value) {
      const up = Number(value) > Number(prev.current);
      setCls("");
      requestAnimationFrame(() => setCls(up ? "flash-up" : "flash-down"));
      prev.current = value;
    }
  }, [value]);
  return <span className={cx("rounded px-1", cls, className)}>{children}</span>;
}

export interface MarketRow {
  id: number;
  name: string;
  deskName: string;
  quoteUnit: string;
  opening: string;
  reference: string;
  lastTraded: string;
  change: string;
  low: string | null;
  high: string | null;
  trades: number;
  lots: number;
  status: string;
  hitBySwan: boolean;
  lotLabel: string;
  lotPrice: string;
}

export function MarketTable({ rows, showBand = true, compact }: { rows: MarketRow[]; showBand?: boolean; compact?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="grid-t">
        <thead>
          <tr>
            <th>Asset</th>
            {!compact && <th>Desk</th>}
            <th className="r">Last traded</th>
            <th className="r">Change</th>
            <th className="r">Phase opening</th>
            <th className="r">Reference</th>
            {showBand && <th className="r">Circuit band</th>}
            <th className="r">Trades</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id}>
              <td>
                <div className="font-medium">{a.name}</div>
                <div className="text-xs text-muted">{a.quoteUnit}</div>
              </td>
              {!compact && <td className="text-muted">{a.deskName}</td>}
              <td className="r font-semibold">
                <Flash value={a.lastTraded}>{formatNum(a.lastTraded)}</Flash>
              </td>
              <td className="r">
                <Change value={a.change} />
              </td>
              <td className="r num text-muted">{formatNum(a.opening)}</td>
              <td className="r num text-muted">{formatNum(a.reference)}</td>
              {showBand && (
                <td className="r num text-xs text-muted whitespace-nowrap">{a.low ? `${formatNum(a.low)} to ${formatNum(a.high)}` : "-"}</td>
              )}
              <td className="r num">{a.trades}</td>
              <td>
                <Pill tone={a.hitBySwan ? (a.status.includes("+") ? "up" : "down") : a.status.startsWith("At upper") ? "up" : a.status.startsWith("At lower") ? "down" : "plain"}>{a.status}</Pill>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface SwanInfo {
  phase: number;
  name: string;
  readAloud: string;
  firedAt: string;
  hits: { assetId: number; name: string; impact: string }[];
}

/** Full-screen announcement, shown once per black swan on each screen, then kept as a banner. */
/** How a black swan moved the market: every hit asset down, every hit asset up, or a mix. */
export function swanMood(swan: SwanInfo) {
  const ups = swan.hits.filter((h) => Number(h.impact) > 0).length;
  const downs = swan.hits.filter((h) => Number(h.impact) < 0).length;
  const mood: "down" | "up" | "mixed" = ups && downs ? "mixed" : downs ? "down" : "up";
  const headline = mood === "mixed" ? "Market shock" : mood === "down" ? "Market crash" : "Market rally";
  const summary =
    mood === "mixed"
      ? `${swan.hits.length} assets repriced: ${ups} up, ${downs} down.`
      : `${swan.hits.length} assets repriced ${mood === "down" ? "lower" : "higher"}.`;
  return { mood, headline, summary, ups, downs };
}

export function BlackSwanOverlay({ swan, storageKey }: { swan: SwanInfo | null; storageKey: string }) {
  const [open, setOpen] = useState(false);
  const id = swan ? `${storageKey}-swan-${swan.phase}-${swan.firedAt}` : null;
  useEffect(() => {
    if (!id) return;
    let seen = false;
    try {
      seen = localStorage.getItem(id) === "1";
    } catch {}
    if (!seen) setOpen(true);
  }, [id]);
  if (!swan) return null;
  const m = swanMood(swan);
  const down = m.mood === "down";
  const ring = m.mood === "mixed" ? "border-warn bg-warn/10" : down ? "border-down bg-down/10" : "border-up bg-up/10";
  const ink = m.mood === "mixed" ? "text-warn" : down ? "text-down" : "text-up";
  const close = () => {
    setOpen(false);
    try {
      if (id) localStorage.setItem(id, "1");
    } catch {}
  };
  return (
    <>
      <div className={cx("border-y px-4 py-2 text-sm", m.mood === "mixed" ? "border-warn/50 bg-warn/10" : down ? "border-down/50 bg-down/10" : "border-up/50 bg-up/10")}>
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-3">
          <Pill tone={m.mood === "mixed" ? "warn" : down ? "down" : "up"}>Black swan</Pill>
          <span className="font-semibold">{swan.name}</span>
          <span className="text-muted">{m.summary} Others unchanged.</span>
          <button className="ml-auto text-xs text-muted underline" onClick={() => setOpen(true)}>
            Read the announcement
          </button>
        </div>
      </div>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Black swan event" className="fixed inset-0 z-50 flex items-center justify-center bg-night/95 p-6" onClick={close}>
          <div className={cx("swan-in max-h-full w-full max-w-3xl overflow-y-auto rounded-2xl border-2 p-8 text-center", ring)} onClick={(e) => e.stopPropagation()}>
            <div className={cx("swan-pulse text-sm font-semibold tracking-wide", ink)}>Black swan event</div>
            <h2 className="font-display mt-3 text-5xl text-gold-soft md:text-6xl">{swan.name}</h2>
            <p className={cx("mt-4 text-3xl font-bold", ink)}>{m.headline}</p>
            <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed">{swan.readAloud}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {swan.hits.map((h) => (
                <Pill key={h.assetId} tone={Number(h.impact) < 0 ? "down" : "up"}>
                  {h.name} {formatPct(h.impact)}
                </Pill>
              ))}
            </div>
            <p className="mt-4 text-sm text-muted">Assets not listed are unchanged. The circuit band of every repriced asset now centres on its new price.</p>
            <Btn kind="primary" className="mt-6" onClick={close}>
              Back to the market
            </Btn>
          </div>
        </div>
      )}
    </>
  );
}

export interface TickerItem {
  id: number;
  asset: string;
  lots: number;
  price: string;
  buyer: string | null;
  seller: string | null;
}

export function Ticker({ items }: { items: TickerItem[] }) {
  if (!items.length) return <div className="px-4 py-3 text-sm text-muted">No trades yet in this competition.</div>;
  const text = items.map((t) =>
    t.buyer ? `${t.buyer} bought ${t.lots} ${t.asset} from ${t.seller} at ${formatINR(t.price)}` : `${t.lots} lots of ${t.asset} traded at ${formatINR(t.price)}`,
  );
  const row = (k: string) => (
    <div className="flex shrink-0 items-center" key={k}>
      {text.map((s, i) => (
        <span key={i} className="num px-6 whitespace-nowrap">
          <span className="text-gold">|</span> <span className="pl-4">{s}</span>
        </span>
      ))}
    </div>
  );
  return (
    <div className="overflow-hidden py-3" aria-label="Latest trades">
      <div className="ticker-track flex w-max">
        {row("a")}
        {row("b")}
      </div>
    </div>
  );
}

export function useToasts() {
  const [toasts, setToasts] = useState<{ id: number; text: string; tone: "up" | "down" | "plain" }[]>([]);
  const push = (text: string, tone: "up" | "down" | "plain" = "plain") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 9000);
  };
  const view = (
    <div className="fixed right-4 bottom-4 z-40 flex w-[min(28rem,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cx(
            "rounded-lg border px-4 py-3 text-sm shadow-lg",
            t.tone === "up" ? "border-up/60 bg-navy" : t.tone === "down" ? "border-down/60 bg-navy" : "border-rule bg-navy",
          )}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
  return { push, view };
}

export function Notice({ tone = "plain", children }: { tone?: "plain" | "warn" | "down" | "up"; children: ReactNode }) {
  return (
    <div
      className={cx(
        "rounded-md border px-3 py-2 text-sm",
        tone === "plain" && "border-rule bg-navy-2/50",
        tone === "warn" && "border-warn/50 bg-warn/10",
        tone === "down" && "border-down/50 bg-down/10",
        tone === "up" && "border-up/50 bg-up/10",
      )}
    >
      {children}
    </div>
  );
}
