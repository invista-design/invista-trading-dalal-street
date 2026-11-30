"use client";
import { useState } from "react";
import { formatDateTime, formatNum, formatPct } from "@/lib/format";
import { Btn, Change, MarketTable, Money, Notice, PHASE_STATUS, Panel, Pill, cx } from "@/components/ui";
import { useAdmin } from "./common";
import type { AdminCore, LeaderRow } from "./types";

export default function ControlTab({ d }: { d: AdminCore }) {
  const { act, confirm } = useAdmin();
  const s = d.settings;
  const st = d.phase.status;
  const live = s.competitionStatus === "live";
  const swan = d.swans.find((b) => b.phase === d.phase.no);
  const swanSet = swan && Object.values(swan.impacts).some((v) => Number(v) !== 0);
  const can = (...x: string[]) => live && x.includes(st);

  const step = async (action: string, title: string, body: string, label: string, danger = false) => {
    if (await confirm({ title, body, confirmLabel: label, danger })) await act(action);
  };

  return (
    <div className="space-y-4">
      {s.competitionStatus === "setup" && (
        <Panel title="Before the competition" tone="gold">
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
            <li>Rename the 15 teams after the draw and hand out their passwords (Teams and portfolios).</li>
            <li>Check the portfolios, the News Pack effects, the black swans and the rules (News, Prices and rules).</li>
            <li>Give each broker the sign-in of their desk. Put the market board on the projector.</li>
          </ol>
          <Btn
            kind="primary"
            className="mt-4"
            onClick={() =>
              step(
                "startCompetition",
                "Start the competition?",
                "Every team receives its portfolio card. Portfolios, team assignments and the Phase 1 opening prices are then fixed.",
                "Start the competition",
              )
            }
          >
            Start the competition
          </Btn>
        </Panel>
      )}

      {s.competitionStatus !== "setup" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <Panel title={`Phase ${d.phase.no}: ${PHASE_STATUS[st]}`} tone="gold" action={<PhaseTimeline d={d} />}>
            {s.competitionStatus === "finished" ? (
              <Notice tone="up">The competition is finished. The final ranking is published on the board and to every team.</Notice>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Btn kind={st === "not_started" ? "primary" : "default"} disabled={!can("not_started", "news_released")} onClick={() => step("releaseNews", `Release the Phase ${d.phase.no} news?`, "Every draft and scheduled news item of this phase, and any uploaded news file, becomes visible to all teams now.", "Release news")}>
                    Release news
                  </Btn>
                  <Btn kind={st === "news_released" ? "primary" : "default"} disabled={!can("news_released", "not_started")} onClick={() => step("startTrading", `Start Phase ${d.phase.no} trading?`, `Brokers can register slips from now. The clock runs for ${s.phaseMinutes} minutes; trading does not stop by itself.`, "Start trading")}>
                    Start trading
                  </Btn>
                  <Btn disabled={!can("trading_active")} onClick={() => act("pauseTrading")}>
                    Pause trading
                  </Btn>
                  <Btn kind={st === "trading_paused" || st === "black_swan_triggered" ? "primary" : "default"} disabled={!can("trading_paused", "black_swan_triggered") || swan?.status === "armed"} onClick={() => act("resumeTrading")}>
                    Resume trading
                  </Btn>
                  <Btn disabled={!can("trading_active", "trading_paused", "black_swan_triggered")} onClick={() => step("closeTrading", `End Phase ${d.phase.no} trading?`, "Let the brokers finish the slips they already hold before you close. After closing, no slip can be registered in this phase unless you reopen it.", "Close trading")}>
                    Close trading
                  </Btn>
                  <Btn kind={st === "trading_closed" ? "primary" : "default"} disabled={!can("trading_closed", "prices_computed")} onClick={() => act("computePrices")}>
                    Compute next prices
                  </Btn>
                  <Btn disabled={!can("trading_closed", "prices_computed")} onClick={() => step("reopenTrading", "Reopen trading?", "Brokers can register slips again. Computed prices are cleared and must be computed again after you close.", "Reopen trading")}>
                    Reopen trading
                  </Btn>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-muted">Clock</span>
                  {[-1, 1, 2, 5].map((m) => (
                    <Btn key={m} disabled={!can("trading_active", "trading_paused", "black_swan_triggered")} onClick={() => act("extendPhase", { minutes: m })}>
                      {m > 0 ? `+${m}` : m} min
                    </Btn>
                  ))}
                  <span className="ml-auto" />
                  <Btn
                    kind={s.tradingLocked ? "primary" : "default"}
                    onClick={() =>
                      s.tradingLocked
                        ? act("lockTransactions", { locked: false })
                        : step("lockTransactions", "Lock all transactions?", "No broker can register any slip until you unlock, whatever the phase status.", "Lock transactions", true).then(() => {})
                    }
                  >
                    {s.tradingLocked ? "Unlock transactions" : "Lock all transactions"}
                  </Btn>
                </div>
                {s.tradingLocked && <Notice tone="down">All transactions are locked.</Notice>}
                {st === "prices_computed" && <Notice tone="up">Prices are computed. Review them below, override any if needed, then publish.</Notice>}
              </div>
            )}
          </Panel>

          <Panel title={`Phase ${d.phase.no} black swan`} tone={swan?.status === "armed" ? "warn" : swan?.status === "fired" ? undefined : undefined}>
            {!swanSet ? (
              <p className="text-sm text-muted">No black swan is set up for this phase. Set one up under Prices and rules.</p>
            ) : (
              <BlackSwanControl d={d} swan={swan!} />
            )}
          </Panel>
        </div>
      )}

      {s.competitionStatus !== "setup" && (
        <div className="grid gap-4 lg:grid-cols-3">
          {d.desks.map((k) => (
            <Panel key={k.code} title={k.name} action={<a className="text-sm text-gold-soft hover:underline" href={`/broker?desk=${k.code}`} target="_blank" rel="noreferrer">Enter a trade here</a>}>
              <div className="grid grid-cols-3 gap-3 text-sm">
                <div>
                  <div className="text-muted">Last ticket</div>
                  <div className="num text-xl font-semibold">{k.lastTicket}</div>
                </div>
                <div>
                  <div className="text-muted">Trades</div>
                  <div className="num text-xl font-semibold">{k.trades}</div>
                </div>
                <div>
                  <div className="text-muted">Rejected</div>
                  <div className="num text-xl font-semibold">{k.rejected}</div>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}

      {s.competitionStatus !== "setup" && (
        <Panel title="Live market" action={<CorrectPrice d={d} />}>
          <MarketTable rows={d.market} />
        </Panel>
      )}

      {s.competitionStatus !== "setup" && d.proposed.length > 0 && <NextPrices d={d} />}

      {s.competitionStatus !== "setup" && <Leaderboard d={d} />}

      <ResetPanel />
    </div>
  );
}

function PhaseTimeline({ d }: { d: AdminCore }) {
  return (
    <div className="flex gap-1">
      {d.phases.map((p) => (
        <Pill key={p.no} tone={p.status === "completed" ? "up" : p.no === d.phase.no ? "gold" : "plain"}>
          Phase {p.no}: {p.status === "completed" ? "Completed" : p.no === d.phase.no ? PHASE_STATUS[p.status] : "Not started"}
        </Pill>
      ))}
    </div>
  );
}

function BlackSwanControl({ d, swan }: { d: AdminCore; swan: AdminCore["swans"][number] }) {
  const { act, confirm } = useAdmin();
  const hits = d.market.filter((m) => Number(swan.impacts[m.id] ?? 0) !== 0);
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="text-base font-semibold">{swan.name}</span>
        <Pill tone={swan.status === "fired" ? "down" : swan.status === "armed" ? "warn" : "plain"}>{swan.status === "not_fired" ? "Not fired" : swan.status === "armed" ? "Armed: desks stopped" : "Fired"}</Pill>
      </div>
      <p className="text-muted">
        {hits.map((h) => `${h.name} ${formatPct(swan.impacts[h.id])}`).join(", ")}. All other assets unchanged.
      </p>
      {swan.status === "not_fired" && (
        <>
          <p className="text-muted">Step 1 stops all 3 desks and shows the last ticket of each. Step 2 moves the hit assets at once and records those tickets as the cut-off.</p>
          <Btn kind="primary" disabled={!["trading_active", "trading_paused"].includes(d.phase.status)} onClick={() => act("armBlackSwan")}>
            Step 1: stop the desks
          </Btn>
        </>
      )}
      {swan.status === "armed" && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {d.desks.map((k) => (
              <div key={k.code} className="rounded-md bg-night p-2 text-center">
                <div className="text-xs text-muted">{k.name}</div>
                <div className="num text-2xl font-semibold">{k.lastTicket}</div>
              </div>
            ))}
          </div>
          <Notice tone="warn">
            <div className="font-semibold">Read aloud</div>
            <p className="mt-1">{swan.readAloud}</p>
          </Notice>
          <div className="flex flex-wrap gap-2">
            <Btn
              kind="danger"
              onClick={async () => {
                if (await confirm({ title: `Fire ${swan.name}?`, body: "The hit assets move on every screen at once. Slips registered after this are checked against the new circuit band. A black swan fires once per phase.", confirmLabel: "Fire the black swan", danger: true }))
                  await act("fireBlackSwan");
              }}
            >
              Step 2: fire the black swan
            </Btn>
            <Btn onClick={() => act("standDownBlackSwan")}>Stand down</Btn>
          </div>
        </>
      )}
      {swan.status === "fired" && (
        <>
          <p>
            Fired at {formatDateTime(swan.firedAt)} by {swan.firedBy}. Cut-off tickets: Equity Desk A {swan.cutoff?.A}, Equity Desk B {swan.cutoff?.B}, Commodity Desk {swan.cutoff?.C}.
          </p>
          {d.phase.status === "black_swan_triggered" && <Notice tone="warn">Trading stays stopped until you press Resume trading.</Notice>}
          <Btn
            kind="ghost"
            onClick={async () => {
              const r = await confirm({
                title: "Undo the black swan?",
                body: "Use this only if it was fired by mistake. Prices return to the phase opening. It is refused if a trade registered after it would fail without it.",
                confirmLabel: "Undo black swan",
                danger: true,
                input: { label: "Reason", required: true },
              });
              if (r) await act("resetBlackSwan", { reason: r });
            }}
          >
            Undo a black swan fired by mistake
          </Btn>
        </>
      )}
    </div>
  );
}

function CorrectPrice({ d }: { d: AdminCore }) {
  const { act, confirm } = useAdmin();
  const [asset, setAsset] = useState("");
  const [price, setPrice] = useState("");
  const allowed = d.settings.competitionStatus === "live" && !["not_started", "completed", "prices_computed"].includes(d.phase.status);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const a = d.market.find((m) => String(m.id) === asset);
        if (!a) return;
        const r = await confirm({
          title: `Correct the last traded price of ${a.name}?`,
          body: `From ${formatNum(a.lastTraded)} to ${formatNum(price)}. It is logged with your reason and can change the next opening price.`,
          confirmLabel: "Correct price",
          input: { label: "Reason", required: true },
        });
        if (r && (await act("correctPrice", { assetId: Number(asset), price, reason: r }))) setPrice("");
      }}
    >
      <select className="w-48" value={asset} onChange={(e) => setAsset(e.target.value)} aria-label="Asset to correct">
        <option value="">Correct a price</option>
        {d.market.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      <input className="num w-32" placeholder="New price" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="New price" />
      <Btn type="submit" disabled={!allowed || !asset || !price}>
        Correct
      </Btn>
    </form>
  );
}

function NextPrices({ d }: { d: AdminCore }) {
  const { act, confirm } = useAdmin();
  const computed = d.phase.status === "prices_computed";
  const pa = d.phaseAssets.filter((p) => p.phase === d.phase.no);
  const [edit, setEdit] = useState<Record<number, string>>({});
  const s = d.settings;
  const last = d.phase.no === 3;
  return (
    <Panel
      title={computed ? `${last ? "Final prices" : `Phase ${d.phase.no + 1} opening prices`}: ready to publish` : `Proposed ${last ? "final prices" : `Phase ${d.phase.no + 1} opening prices`} if the phase closed now`}
      tone={computed ? "gold" : undefined}
      action={
        computed && (
          <Btn
            kind="primary"
            onClick={async () => {
              if (
                await confirm({
                  title: last ? "Publish the final prices?" : `Publish the Phase ${d.phase.no + 1} opening prices?`,
                  body: last ? "The competition ends and the final ranking goes live on every screen." : `Phase ${d.phase.no} is completed and Phase ${d.phase.no + 1} becomes the phase in play, ready for its news.`,
                  confirmLabel: "Publish",
                })
              )
                await act("publishPrices");
            }}
          >
            Publish {last ? "final prices" : "opening prices"}
          </Btn>
        )
      }
    >
      <p className="mb-3 text-sm text-muted">
        Next price = reference price × (1 + {formatPct(s.newsWeight, 0, false)} × news effect + {formatPct(s.tradingWeight, 0, false)} × trading move), rounded to 2 decimals. Trading move = last
        traded price ÷ reference price - 1. Confidential: never show this table on the projector.
      </p>
      <div className="overflow-x-auto">
        <table className="grid-t">
          <thead>
            <tr>
              <th>Asset</th>
              <th className="r">Opening</th>
              <th className="r">Black swan</th>
              <th className="r">Reference</th>
              <th className="r">Last traded</th>
              <th className="r">Trading move</th>
              <th className="r">News effect</th>
              <th className="r">News only price</th>
              <th className="r">Suggested</th>
              {computed && <th className="r">Override</th>}
              {computed && <th className="r">Will publish</th>}
            </tr>
          </thead>
          <tbody>
            {d.proposed.map((p) => {
              const a = d.market.find((m) => m.id === p.assetId)!;
              const row = pa.find((x) => x.assetId === p.assetId);
              const used = row?.confirmedNext ?? row?.suggestedNext ?? p.suggestedNext;
              return (
                <tr key={p.assetId}>
                  <td>{a.name}</td>
                  <td className="r num">{formatNum(p.opening)}</td>
                  <td className="r">{Number(p.impact) ? <Change value={p.impact} /> : <span className="text-muted">-</span>}</td>
                  <td className="r num">{formatNum(p.reference)}</td>
                  <td className="r num">{formatNum(p.lastTraded)}</td>
                  <td className="r">
                    <Change value={p.tradingMove} />
                  </td>
                  <td className="r">
                    <Change value={p.newsEffect} />
                  </td>
                  <td className="r num text-muted">{formatNum(p.newsPrice)}</td>
                  <td className="r num font-semibold">{formatNum(computed ? row?.suggestedNext : p.suggestedNext)}</td>
                  {computed && (
                    <td className="r">
                      <div className="flex justify-end gap-1">
                        <input className="num w-28" placeholder={row?.confirmedNext ?? ""} value={edit[p.assetId] ?? ""} onChange={(e) => setEdit({ ...edit, [p.assetId]: e.target.value })} aria-label={`Override for ${a.name}`} />
                        <Btn disabled={!edit[p.assetId]} onClick={async () => (await act("setConfirmedPrice", { assetId: p.assetId, price: edit[p.assetId] })) && setEdit({ ...edit, [p.assetId]: "" })}>
                          Set
                        </Btn>
                        {row?.confirmedNext && <Btn kind="ghost" onClick={() => act("setConfirmedPrice", { assetId: p.assetId, price: null })}>Clear</Btn>}
                      </div>
                    </td>
                  )}
                  {computed && <td className={cx("r num font-semibold", row?.confirmedNext && "text-gold-soft")}>{formatNum(used)}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function Leaderboard({ d }: { d: AdminCore }) {
  const { act } = useAdmin();
  const s = d.settings;
  return (
    <Panel
      title={s.competitionStatus === "finished" ? "Final ranking" : "Live leaderboard"}
      action={
        <>
          <label className="m-0 flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" className="w-auto" checked={s.leaderboardVisible} onChange={(e) => act("updateSettings", { settings: { leaderboardVisible: e.target.checked } })} />
            Show to teams and on the board
          </label>
          <a href="/api/admin/export" className="rounded-md border border-rule px-3 py-1.5 text-sm hover:border-gold">
            Download results (Excel)
          </a>
        </>
      }
    >
      <TieDecisions d={d} />
      <div className="overflow-x-auto">
        <table className="grid-t">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Team</th>
              <th className="r">Value now</th>
              <th className="r">Profit or loss</th>
              <th className="r">Return</th>
              <th className="r">Cash</th>
              <th className="r">Holdings</th>
              <th className="r">After Phase 1</th>
              <th className="r">After Phase 2</th>
              <th className="r">Final</th>
              <th className="r">Trades</th>
            </tr>
          </thead>
          <tbody>
            {d.leaderboard.map((r) => (
              <tr key={r.teamId} className={!r.active ? "text-muted" : ""}>
                <td className="num font-semibold">
                  {r.rank || "-"} {r.tied && <Pill tone="warn">Tied</Pill>}
                </td>
                <td>
                  {r.name} {!r.active && <Pill>Removed</Pill>}
                </td>
                <td className="r">
                  <Money value={r.value} />
                </td>
                <td className="r">
                  <Money value={r.profit} signed />
                </td>
                <td className="r">
                  <Change value={r.change} />
                </td>
                <td className="r">
                  <Money value={r.cash} />
                </td>
                <td className="r">
                  <Money value={r.holdings} />
                </td>
                <td className="r">
                  <Money value={r.after1} />
                </td>
                <td className="r">
                  <Money value={r.after2} />
                </td>
                <td className="r">
                  <Money value={r.final} />
                </td>
                <td className="r num">{r.trades}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">Value = cash + lots × price per lot at the last traded prices. After Phase 1 is valued at the Phase 2 opening prices, as in the model. Tie rule: equal values are ordered by the value after the previous phase, then by the earlier last registered trade in the current phase. Teams still level, or with no trade in the current phase, stay tied until you decide the order.</p>
    </Panel>
  );
}

/** Ties the rule cannot settle: the organisers decide the order here. */
function TieDecisions({ d }: { d: AdminCore }) {
  const { act } = useAdmin();
  const groups: LeaderRow[][] = [];
  for (const r of d.leaderboard) {
    if (!r.tied || !r.active) continue;
    const g = groups.find((x) => x[0].rank === r.rank);
    if (g) g.push(r);
    else groups.push([r]);
  }
  const recorded = d.settings.tieOrder.length > 0;
  if (!groups.length && !recorded) return null;
  return (
    <div className="mb-4 space-y-3">
      {groups.map((g) => (
        <TieGroup key={g.map((r) => r.teamId).join("-")} group={g} onSave={(ids) => act("setTieOrder", { teamIds: ids })} />
      ))}
      {recorded && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted">
          Your recorded tie decisions are in use on the leaderboard.
          <Btn kind="ghost" onClick={() => act("setTieOrder", { teamIds: [] })}>
            Clear recorded tie decisions
          </Btn>
        </div>
      )}
    </div>
  );
}

function TieGroup({ group, onSave }: { group: LeaderRow[]; onSave: (ids: number[]) => void }) {
  const [order, setOrder] = useState(group.map((r) => r.teamId));
  const name = (id: number) => group.find((r) => r.teamId === id)?.name ?? "";
  const move = (i: number) => setOrder((o) => { const n = [...o]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; });
  return (
    <Notice tone="warn">
      <div className="font-semibold">
        Tie at rank {group[0].rank}: {group.map((r) => r.name).join(", ")}
      </div>
      <p className="mt-1">
        The tie rule cannot separate these teams: same value, same value after the previous phase, and either the same time of last trade or no registered trade in the current phase. The rulebook says the organisers decide. Put the teams in order and save.
      </p>
      <ol className="mt-2 space-y-1">
        {order.map((id, i) => (
          <li key={id} className="flex items-center gap-3">
            <span className="num w-6 text-right">{group[0].rank + i}</span>
            <span className="min-w-40">{name(id)}</span>
            {i > 0 && (
              <Btn kind="ghost" onClick={() => move(i)}>
                Move up
              </Btn>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-2">
        <Btn kind="primary" onClick={() => onSave(order)}>
          Save this order
        </Btn>
      </div>
    </Notice>
  );
}

function ResetPanel() {
  const { act, confirm } = useAdmin();
  const [newPasswords, setNewPasswords] = useState(true);
  const [restoreOriginal, setRestoreOriginal] = useState(false);
  return (
    <Panel title="Reset the competition" tone="warn">
      <p className="max-w-4xl text-sm text-muted">
        Use this after a practice run. Every trade, rejected slip, price and position is cleared, all 3 phases and black swans go back to not started, all news goes
        back to draft and every team starts again from its portfolio card. Teams are signed out. Team names, portfolio cards and broker and organiser accounts stay. The
        audit log is never cleared: it keeps a full copy of the run before the reset.
      </p>
      <div className="mt-3 space-y-2 text-sm">
        <label className="m-0 flex items-start gap-2 text-ink">
          <input type="checkbox" className="mt-0.5" checked={newPasswords} onChange={(e) => setNewPasswords(e.target.checked)} />
          <span>
            Give every team a new password
            <span className="block text-xs text-muted">Recommended when people other than the real teams used the practice logins.</span>
          </span>
        </label>
        <label className="m-0 flex items-start gap-2 text-ink">
          <input type="checkbox" className="mt-0.5" checked={restoreOriginal} onChange={(e) => setRestoreOriginal(e.target.checked)} />
          <span>
            Also put back the original News Pack, black swan cards and rules
            <span className="block text-xs text-muted">Leave this off to keep your edits to the news, the news effects, the black swans and the rules.</span>
          </span>
        </label>
      </div>
      <Btn
        kind="danger"
        className="mt-4"
        onClick={async () => {
          const v = await confirm({
            title: "Reset the whole competition?",
            body: `The practice run is cleared and the site returns to set-up, ready for the real competition.${newPasswords ? " Every team gets a new password." : ""}${
              restoreOriginal ? " News, black swans and rules go back to the original set-up." : ""
            } Type RESET to confirm.`,
            confirmLabel: "Reset competition",
            danger: true,
            input: { label: "Type RESET", mustEqual: "RESET" },
          });
          if (v) await act("resetCompetition", { confirm: v, newPasswords, restoreOriginal });
        }}
      >
        Reset competition
      </Btn>
    </Panel>
  );
}
