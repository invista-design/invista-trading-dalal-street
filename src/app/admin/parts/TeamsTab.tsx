"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { formatDateTime, formatNum, formatTime } from "@/lib/format";
import { Btn, Money, Notice, Panel, Pill, cx } from "@/components/ui";
import { useAdmin, usePart } from "./common";
import type { AdminCore } from "./types";

interface Setup {
  assets: { id: number; name: string; unitsPerLot: string; phase1Opening: string }[];
  portfolios: { portfolioNo: number; cash: string; lots: Record<string, number>; holdings: string; value: string }[];
  staff: { id: number; username: string; displayName: string; role: string; desk: string | null; active: boolean }[];
}

export default function TeamsTab({ d }: { d: AdminCore }) {
  const { data: setup } = usePart<Setup>("/api/admin?part=setup", d.version);
  const [view, setView] = useState<number | null>(null);
  return (
    <div className="space-y-4">
      <TeamsTable d={d} cards={setup?.portfolios.map((p) => p.portfolioNo) ?? []} onView={setView} />
      {setup && <Portfolios d={d} setup={setup} />}
      {setup && <Staff setup={setup} />}
      {view !== null && <TeamDetail id={view} version={d.version} onClose={() => setView(null)} />}
    </div>
  );
}

function TeamsTable({ d, cards, onView }: { d: AdminCore; cards: number[]; onView: (id: number) => void }) {
  const { act, confirm } = useAdmin();
  const setupMode = d.settings.competitionStatus === "setup";
  const finished = d.settings.competitionStatus === "finished";
  const pad = (n: number) => String(n).padStart(2, "0");
  const [edits, setEdits] = useState<Record<number, { name?: string; portfolioNo?: string; loginCode?: string }>>({});
  const [show, setShow] = useState(false);
  const [add, setAdd] = useState({ name: "", portfolioNo: "", loginCode: "" });
  const lb = new Map(d.leaderboard.map((r) => [r.teamId, r]));
  const used = new Set(d.teams.map((t) => t.portfolioNo));
  return (
    <Panel
      title={`Teams (${d.teams.filter((t) => t.active).length} in the competition${d.teams.some((t) => !t.active) ? `, ${d.teams.filter((t) => !t.active).length} removed` : ""})`}
      action={
        <label className="m-0 flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="w-auto" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show passwords
        </label>
      }
    >
      <div className="overflow-x-auto">
        <table className="grid-t">
          <thead>
            <tr>
              <th>Portfolio</th>
              <th>Team name</th>
              <th>Password</th>
              <th>In the competition</th>
              <th>Login</th>
              {!setupMode && <th className="r">Value</th>}
              {!setupMode && <th className="r">Cash</th>}
              <th />
            </tr>
          </thead>
          <tbody>
            {d.teams.map((t) => {
              const e = edits[t.id] ?? {};
              const dirty = e.name !== undefined || e.portfolioNo !== undefined || e.loginCode !== undefined;
              const r = lb.get(t.id);
              return (
                <tr key={t.id} className={!t.active ? "text-muted" : ""}>
                  <td>
                    {setupMode ? (
                      <select className="w-24" value={e.portfolioNo ?? String(t.portfolioNo ?? "")} onChange={(x) => setEdits({ ...edits, [t.id]: { ...e, portfolioNo: x.target.value } })}>
                        <option value="">None</option>
                        {cards.map((n) => (
                          <option key={n} value={n} disabled={used.has(n) && n !== t.portfolioNo}>
                            {pad(n)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="num">{t.portfolioNo ? String(t.portfolioNo).padStart(2, "0") : "-"}</span>
                    )}
                  </td>
                  <td>
                    <input className="min-w-44" value={e.name ?? t.name} onChange={(x) => setEdits({ ...edits, [t.id]: { ...e, name: x.target.value } })} aria-label="Team name" />
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <input
                        className="num w-20 tracking-widest"
                        maxLength={3}
                        value={e.loginCode ?? (show ? t.loginCode : "•••")}
                        onFocus={() => !show && setShow(true)}
                        onChange={(x) => setEdits({ ...edits, [t.id]: { ...e, loginCode: x.target.value.toUpperCase() } })}
                        aria-label="Password"
                      />
                      <Btn kind="ghost" onClick={() => act("resetTeamCode", { id: t.id })} title="Give the team a new random password">
                        New
                      </Btn>
                    </div>
                    {t.lockedUntil && new Date(t.lockedUntil) > new Date() && <div className="mt-1 text-xs text-warn">Locked until {formatTime(t.lockedUntil)}</div>}
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      className="w-auto"
                      checked={t.active}
                      aria-label="In the competition"
                      onChange={async (x) => {
                        if (
                          !x.target.checked &&
                          !(await confirm({
                            title: `Remove ${t.name} from the competition?`,
                            body: "The team is signed out, brokers can no longer register its slips and it leaves the ranking. Its trades stay on record for the teams it traded with. Tick the box again to bring it back.",
                            confirmLabel: "Remove from competition",
                            danger: true,
                          }))
                        )
                          return;
                        act("saveTeam", { team: { id: t.id, name: t.name, active: x.target.checked } });
                      }}
                    />
                  </td>
                  <td>
                    <input type="checkbox" className="w-auto" checked={t.loginEnabled} aria-label="Login allowed" onChange={(x) => act("saveTeam", { team: { id: t.id, name: t.name, loginEnabled: x.target.checked } })} />
                  </td>
                  {!setupMode && (
                    <td className="r">
                      <Money value={r?.value} />
                    </td>
                  )}
                  {!setupMode && (
                    <td className="r">
                      <Money value={r?.cash} />
                    </td>
                  )}
                  <td className="whitespace-nowrap">
                    <div className="flex gap-1">
                      <Btn
                        kind={dirty ? "primary" : "default"}
                        disabled={!dirty}
                        onClick={async () => {
                          const ok = await act("saveTeam", {
                            team: { id: t.id, name: e.name ?? t.name, portfolioNo: e.portfolioNo === undefined ? undefined : e.portfolioNo ? Number(e.portfolioNo) : null, loginCode: e.loginCode },
                          });
                          if (ok) setEdits({ ...edits, [t.id]: {} });
                        }}
                      >
                        Save
                      </Btn>
                      {!setupMode && <Btn onClick={() => onView(t.id)}>Portfolio</Btn>}
                      {!finished && (
                        <Btn
                          kind="ghost"
                          onClick={async () => {
                            const traded = (r?.trades ?? 0) > 0;
                            if (!setupMode && traded) {
                              await confirm({
                                title: `${t.name} cannot be deleted`,
                                body: `It has ${r?.trades} registered trade${r?.trades === 1 ? "" : "s"}, which the other teams' records depend on. Untick "In the competition" to remove it instead: it is signed out, brokers can no longer register its slips and it leaves the ranking.`,
                                confirmLabel: "Understood",
                              });
                              return;
                            }
                            const ok = await confirm({
                              title: `Delete ${t.name}?`,
                              body: setupMode
                                ? "The team and its password are removed. Its portfolio card becomes free for another team."
                                : "The team has no trades. It is removed with its password, cash and lots, and its portfolio card becomes free. Position limits stay as they were at the start.",
                              confirmLabel: "Delete team",
                              danger: true,
                            });
                            if (ok) await act("deleteTeam", { id: t.id });
                          }}
                        >
                          Delete
                        </Btn>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!finished ? (
        <form
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              !setupMode &&
              !(await confirm({
                title: `Add ${add.name.trim()} during the competition?`,
                body: `The team joins Phase ${d.phase.no} now with the cash and lots of Portfolio ${add.portfolioNo}. Teams already playing are not changed and position limits stay as they were at the start.`,
                confirmLabel: "Add team",
              }))
            )
              return;
            const r = await act("saveTeam", { team: { name: add.name, portfolioNo: add.portfolioNo ? Number(add.portfolioNo) : null, loginCode: add.loginCode || undefined } });
            if (r) setAdd({ name: "", portfolioNo: "", loginCode: "" });
          }}
        >
          <div>
            <label htmlFor="an">New team name</label>
            <input id="an" value={add.name} onChange={(e) => setAdd({ ...add, name: e.target.value })} />
          </div>
          <div>
            <label htmlFor="ap">Portfolio</label>
            <select id="ap" className="w-36" value={add.portfolioNo} onChange={(e) => setAdd({ ...add, portfolioNo: e.target.value })}>
              <option value="">{setupMode ? "None yet" : "Choose a free card"}</option>
              {cards
                .filter((n) => !used.has(n))
                .map((n) => (
                  <option key={n} value={n}>
                    {pad(n)}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label htmlFor="ac">Password (blank = random)</label>
            <input id="ac" className="num w-24" maxLength={3} value={add.loginCode} onChange={(e) => setAdd({ ...add, loginCode: e.target.value.toUpperCase() })} />
          </div>
          <Btn type="submit" disabled={!add.name.trim() || (!setupMode && !add.portfolioNo)}>
            Add team
          </Btn>
          {cards.every((n) => used.has(n)) && <span className="pb-2 text-xs text-warn">Every portfolio card is in use. Add a card under Portfolio cards first.</span>}
        </form>
      ) : (
        <p className="mt-3 text-xs text-muted">The competition is finished, so teams can no longer be added or deleted.</p>
      )}
      {!setupMode && !finished && (
        <p className="mt-3 text-xs text-muted">
          During the competition a new team needs a free portfolio card and starts from it straight away. A team with no trades can be deleted. A team that has traded can only be
          removed (untick In the competition), because its trades belong to the other teams too. Renaming keeps every trade.
        </p>
      )}
      <p className="mt-2 text-xs text-muted">A password is 1 letter and 2 digits, for example A27. The letter is not case-sensitive. 5 wrong tries lock the team for 5 minutes.</p>
    </Panel>
  );
}

function Portfolios({ d, setup }: { d: AdminCore; setup: Setup }) {
  const { act, confirm } = useAdmin();
  const setupMode = d.settings.competitionStatus === "setup";
  const [edits, setEdits] = useState<Record<number, { cash?: string; lots: Record<string, number> }>>({});
  const [copy, setCopy] = useState("1");
  const owner = new Map(d.teams.map((t) => [t.portfolioNo, t.name]));
  return (
    <Panel
      title={`Portfolio cards (${setup.portfolios.length})`}
      action={
        <div className="flex items-center gap-2">
          <select className="w-44" value={copy} onChange={(e) => setCopy(e.target.value)} aria-label="Start the new card from">
            <option value="">Start from an empty card</option>
            {setup.portfolios.map((p) => (
              <option key={p.portfolioNo} value={p.portfolioNo}>
                Copy of Portfolio {String(p.portfolioNo).padStart(2, "0")}
              </option>
            ))}
          </select>
          <Btn onClick={() => act("addPortfolio", { copyFrom: copy ? Number(copy) : null })}>Add a portfolio card</Btn>
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="grid-t">
          <thead>
            <tr>
              <th>Portfolio</th>
              <th>Team</th>
              {setup.assets.map((a) => (
                <th key={a.id} className="r">
                  {a.name}
                </th>
              ))}
              <th className="r">Cash</th>
              <th className="r">Holdings</th>
              <th className="r">Starting value</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {setup.portfolios.map((p) => {
              const e = edits[p.portfolioNo] ?? { lots: {} };
              const dirty = e.cash !== undefined || Object.keys(e.lots).length > 0;
              // a card can change before the start, or later while no team holds it
              const editable = setupMode || !owner.has(p.portfolioNo);
              return (
                <tr key={p.portfolioNo}>
                  <td className="num">{String(p.portfolioNo).padStart(2, "0")}</td>
                  <td className="text-muted">{owner.get(p.portfolioNo) ?? "-"}</td>
                  {setup.assets.map((a) => (
                    <td key={a.id} className={cx("r num", (p.lots[a.id] ?? 0) > 0 && "text-gold-soft")}>
                      {editable ? (
                        <input
                          className="num w-16 text-right"
                          value={e.lots[a.id] ?? p.lots[a.id] ?? 0}
                          onChange={(x) => setEdits({ ...edits, [p.portfolioNo]: { ...e, lots: { ...e.lots, [a.id]: Number(x.target.value.replace(/\D/g, "") || 0) } } })}
                          aria-label={`${a.name} lots`}
                        />
                      ) : (
                        p.lots[a.id] ?? 0
                      )}
                    </td>
                  ))}
                  <td className="r">
                    {editable ? (
                      <input className="num w-32 text-right" value={e.cash ?? p.cash} onChange={(x) => setEdits({ ...edits, [p.portfolioNo]: { ...e, cash: x.target.value } })} aria-label="Cash" />
                    ) : (
                      <Money value={p.cash} />
                    )}
                  </td>
                  <td className="r">
                    <Money value={p.holdings} />
                  </td>
                  <td className="r font-semibold">
                    <Money value={p.value} />
                  </td>
                  <td className="whitespace-nowrap">
                    {editable ? (
                      <div className="flex gap-1">
                        <Btn
                          kind={dirty ? "primary" : "default"}
                          disabled={!dirty}
                          onClick={async () => (await act("savePortfolio", { portfolioNo: p.portfolioNo, cash: e.cash, lots: e.lots })) && setEdits({ ...edits, [p.portfolioNo]: { lots: {} } })}
                        >
                          Save
                        </Btn>
                        {!owner.has(p.portfolioNo) && (
                          <Btn
                            kind="ghost"
                            onClick={async () =>
                              (await confirm({ title: `Delete Portfolio ${p.portfolioNo}?`, body: "No team holds this card. It is removed from the list.", confirmLabel: "Delete card", danger: true })) &&
                              act("deletePortfolio", { portfolioNo: p.portfolioNo })
                            }
                          >
                            Delete
                          </Btn>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-muted">In play</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">
        Starting value at the Phase 1 opening prices. Before the start, the maximum lots per asset follow the cards of the teams in the competition; when the competition starts
        they are fixed for the rest of the event. A card held by a team is fixed once the competition starts.
      </p>
    </Panel>
  );
}

function Staff({ setup }: { setup: Setup }) {
  const { act } = useAdmin();
  const empty = { id: 0, username: "", displayName: "", role: "broker", desk: "A", password: "", active: true };
  const [f, setF] = useState(empty);
  return (
    <Panel title="Broker and organiser accounts">
      <table className="grid-t">
        <thead>
          <tr>
            <th>Username</th>
            <th>Name</th>
            <th>Role</th>
            <th>Desk</th>
            <th>Active</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {setup.staff.map((u) => (
            <tr key={u.id} className={!u.active ? "text-muted" : ""}>
              <td className="num">{u.username}</td>
              <td>{u.displayName}</td>
              <td>{u.role === "organiser" ? "Organiser" : "Broker"}</td>
              <td>{u.desk ? { A: "Equity Desk A", B: "Equity Desk B", C: "Commodity Desk" }[u.desk] : "-"}</td>
              <td>{u.active ? "Yes" : "No"}</td>
              <td>
                <Btn kind="ghost" onClick={() => setF({ id: u.id, username: u.username, displayName: u.displayName, role: u.role, desk: u.desk ?? "A", password: "", active: u.active })}>
                  Edit
                </Btn>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="mt-4 grid items-end gap-2 md:grid-cols-7"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await act("saveStaff", { user: { ...f, id: f.id || undefined, desk: f.role === "broker" ? f.desk : null } });
          if (r) setF(empty);
        }}
      >
        <div>
          <label htmlFor="su">Username</label>
          <input id="su" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
        </div>
        <div>
          <label htmlFor="sn">Name</label>
          <input id="sn" value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
        </div>
        <div>
          <label htmlFor="sr">Role</label>
          <select id="sr" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            <option value="broker">Broker</option>
            <option value="organiser">Organiser</option>
          </select>
        </div>
        <div>
          <label htmlFor="sd">Desk</label>
          <select id="sd" value={f.desk} disabled={f.role !== "broker"} onChange={(e) => setF({ ...f, desk: e.target.value })}>
            <option value="A">Equity Desk A</option>
            <option value="B">Equity Desk B</option>
            <option value="C">Commodity Desk</option>
          </select>
        </div>
        <div>
          <label htmlFor="sp">{f.id ? "New password (optional)" : "Password"}</label>
          <input id="sp" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </div>
        <label className="m-0 flex items-center gap-2 pb-2 text-sm text-ink">
          <input type="checkbox" className="w-auto" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          Active
        </label>
        <div className="flex gap-2">
          <Btn type="submit" kind="primary" disabled={!f.username}>
            {f.id ? "Save" : "Add account"}
          </Btn>
          {f.id ? <Btn onClick={() => setF(empty)}>Cancel</Btn> : null}
        </div>
      </form>
    </Panel>
  );
}

interface TeamDetailData {
  team: { name: string; portfolioNo: number | null };
  overview: { value: string; cash: string; holdings: string; profit: string; change: string; startValue: string };
  holdings: { assetId: number; name: string; lots: number; price: string; value: string; maxLots: number }[];
  history: { key: string; id: string; phase: number; at: string; asset: string; side: string; lots: number; price: string; counterparty: string; cashAfter: string | null; status: string; note: string }[];
}

function TeamDetail({ id, version, onClose }: { id: number; version: number; onClose: () => void }) {
  const [d, setD] = useState<TeamDetailData | null>(null);
  useEffect(() => {
    api<TeamDetailData>(`/api/admin?part=team&id=${id}`).then(setD);
  }, [id, version]);
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-40 flex justify-end bg-night/70" onClick={onClose}>
      <div className="h-full w-full max-w-4xl overflow-auto border-l border-rule bg-navy p-5" onClick={(e) => e.stopPropagation()}>
        {!d ? (
          <p className="text-muted">Loading</p>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center">
              <h2 className="text-xl font-semibold">
                {d.team.name} <span className="text-sm text-muted">Portfolio {d.team.portfolioNo}</span>
              </h2>
              <Btn className="ml-auto" onClick={onClose}>
                Close
              </Btn>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div>
                <div className="text-xs text-muted">Value</div>
                <Money value={d.overview.value} />
              </div>
              <div>
                <div className="text-xs text-muted">Cash</div>
                <Money value={d.overview.cash} />
              </div>
              <div>
                <div className="text-xs text-muted">Holdings</div>
                <Money value={d.overview.holdings} />
              </div>
              <div>
                <div className="text-xs text-muted">Profit or loss</div>
                <Money value={d.overview.profit} signed />
              </div>
            </div>
            <table className="grid-t">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th className="r">Lots</th>
                  <th className="r">Price</th>
                  <th className="r">Value</th>
                  <th className="r">Maximum</th>
                </tr>
              </thead>
              <tbody>
                {d.holdings.map((h) => (
                  <tr key={h.assetId} className={h.lots ? "" : "text-muted"}>
                    <td>{h.name}</td>
                    <td className="r num">{h.lots}</td>
                    <td className="r num">{formatNum(h.price)}</td>
                    <td className="r num">{formatNum(h.value)}</td>
                    <td className="r num">{h.maxLots}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 className="font-semibold">Transactions</h3>
            {d.history.length === 0 ? (
              <Notice>No slips yet.</Notice>
            ) : (
              <table className="grid-t">
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Time</th>
                    <th>Asset</th>
                    <th>Side</th>
                    <th className="r">Lots</th>
                    <th className="r">Price</th>
                    <th>Other team</th>
                    <th className="r">Cash after</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {d.history.map((h) => (
                    <tr key={h.key}>
                      <td className="num">{h.id || "-"}</td>
                      <td className="num whitespace-nowrap">{formatDateTime(h.at)}</td>
                      <td>{h.asset}</td>
                      <td>{h.side}</td>
                      <td className="r num">{h.lots}</td>
                      <td className="r num">{formatNum(h.price)}</td>
                      <td>{h.counterparty}</td>
                      <td className="r">
                        <Money value={h.cashAfter} />
                      </td>
                      <td>
                        <Pill tone={h.status === "Executed" ? "up" : h.status === "Rejected" ? "down" : "warn"}>{h.status}</Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
