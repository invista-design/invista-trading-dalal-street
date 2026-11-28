"use client";
import { useState } from "react";
import { useLive } from "@/lib/client";
import { BlackSwanOverlay, Brand, LiveDot, PhaseBadge, Pill, SignOut, cx, useToasts } from "@/components/ui";
import { Ctx, callAction, useConfirmDialog } from "./parts/common";
import type { AdminCore } from "./parts/types";
import ControlTab from "./parts/ControlTab";
import TradesTab from "./parts/TradesTab";
import TeamsTab from "./parts/TeamsTab";
import NewsTab from "./parts/NewsTab";
import SetupTab from "./parts/SetupTab";
import AuditTab from "./parts/AuditTab";
import ContentTab from "./parts/ContentTab";

const TABS = ["Control centre", "Trades", "Teams and portfolios", "News", "Rulebook and profiles", "Prices and rules", "Audit log"] as const;

export default function AdminPage() {
  const { data, error, reload, connected } = useLive<AdminCore>("/api/admin?part=core");
  const [tab, setTab] = useState<(typeof TABS)[number]>("Control centre");
  const toasts = useToasts();
  const dialog = useConfirmDialog();

  const act = async (action: string, payload: Record<string, unknown> = {}, opts: { quiet?: boolean } = {}) => {
    try {
      const r = await callAction(action, payload);
      if (!opts.quiet && r.message) toasts.push(String(r.message), "up");
      reload();
      return r;
    } catch (e) {
      toasts.push((e as Error).message, "down");
      return null;
    }
  };

  if (!data) return <main className="p-8 text-muted">{error ?? "Loading the control centre"}</main>;
  const s = data.settings;

  return (
    <Ctx.Provider value={{ act, confirm: dialog.confirm, reload }}>
      <div className="min-h-screen pb-16">
        <Brand
          eventName={s.eventName}
          sub="Organiser control centre"
          right={
            <>
              {s.competitionStatus === "setup" ? <Pill tone="warn">Set-up</Pill> : <PhaseBadge no={data.phase.no} status={data.phase.status} secondsLeft={data.phase.secondsLeft} finished={s.competitionStatus === "finished"} />}
              {s.tradingLocked && <Pill tone="down">Transactions locked</Pill>}
              <LiveDot connected={connected} />
              <a href="/board" target="_blank" rel="noreferrer" className="text-sm text-muted hover:text-ink">
                Open market board
              </a>
              <SignOut />
            </>
          }
        />
        <BlackSwanOverlay swan={data.swan} storageKey="organiser" />
        <nav className="mx-auto flex max-w-[1500px] gap-1 overflow-x-auto border-b border-rule px-4" aria-label="Sections">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cx("border-b-2 px-4 py-3 text-sm whitespace-nowrap", tab === t ? "border-gold text-ink" : "border-transparent text-muted hover:text-ink")}
            >
              {t}
            </button>
          ))}
        </nav>
        <main className="mx-auto max-w-[1500px] px-4 py-4">
          {tab === "Control centre" && <ControlTab d={data} />}
          {tab === "Trades" && <TradesTab d={data} />}
          {tab === "Teams and portfolios" && <TeamsTab d={data} />}
          {tab === "News" && <NewsTab d={data} />}
          {tab === "Rulebook and profiles" && <ContentTab d={data} />}
          {tab === "Prices and rules" && <SetupTab d={data} />}
          {tab === "Audit log" && <AuditTab version={data.version} />}
        </main>
        {toasts.view}
        {dialog.view}
      </div>
    </Ctx.Provider>
  );
}
