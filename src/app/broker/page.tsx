"use client";
import { useEffect, useMemo, useState } from "react";
import { api, newKey, useLive } from "@/lib/client";
import { formatINR, formatNum, formatTime } from "@/lib/format";
import { BlackSwanOverlay, Brand, Btn, LiveDot, Notice, Panel, PhaseBadge, Pill, SignOut, SwanInfo, cx } from "@/components/ui";

interface DeskAsset {
  id: number;
  name: string;
  quoteUnit: string;
  unitsPerLot: string;
  lotLabel: string;
  opening: string;
  reference: string;
  lastTraded: string;
  low: string | null;
  high: string | null;
  trades: number;
  positionLimit: number;
  hitBySwan: boolean;
}
interface BrokerData {
  version: number;
  eventName: string;
  competitionStatus: string;
  tradingLocked: boolean;
  circuitPct: string;
  circuitBase: number;
  desk: "A" | "B" | "C" | null;
  deskName: string;
  phase: { no: number; status: string; secondsLeft: number | null };
  swanArmed: boolean;
  swan: SwanInfo | null;
  assets: DeskAsset[];
  teams: { id: number; name: string; portfolioNo: number | null }[];
  tickets: { id: number; ticket: string; asset: string; buyer: string; seller: string; lots: number; price: string; value: string; status: string; afterSwan: boolean; at: string; by: string }[];
  rejected: { id: number; at: string; message: string; asset: string | null; buyer: string | null; seller: string | null; lots: string; price: string }[];
}
interface Result {
  ok: boolean;
  code: string;
  message: string;
  ticket?: string;
  value?: string;
  low?: string | null;
  high?: string | null;
  replayed?: boolean;
}

const blank = { buyerId: "", sellerId: "", assetId: "", lots: "", price: "" };

export default function BrokerPage() {
  const [deskParam, setDeskParam] = useState<string | null>(null);
  useEffect(() => setDeskParam(new URLSearchParams(window.location.search).get("desk")), []);
  const { data, error, connected } = useLive<BrokerData>(`/api/broker${deskParam ? `?desk=${deskParam}` : ""}`);
  const [f, setF] = useState(blank);
  const [key, setKey] = useState(newKey());
  const [stage, setStage] = useState<"edit" | "review" | "done">("edit");
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);

  const asset = data?.assets.find((a) => String(a.id) === f.assetId);
  const value = useMemo(() => {
    const l = Number(f.lots), p = Number(f.price);
    if (!asset || !(l > 0) || !(p > 0)) return null;
    return Math.round(l * p * Number(asset.unitsPerLot) * 100) / 100;
  }, [f.lots, f.price, asset]);
  const team = (id: string) => data?.teams.find((t) => String(t.id) === id)?.name ?? "";

  if (!data) return <main className="p-8 text-muted">{error ?? "Loading the desk"}</main>;
  const open = data.competitionStatus === "live" && data.phase.status === "trading_active" && !data.tradingLocked;
  const set = (k: keyof typeof blank, v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    if (stage !== "edit") setStage("edit");
    setRes(null);
  };
  const filled = f.buyerId && f.sellerId && f.assetId && f.lots && f.price;

  const review = async () => {
    setBusy(true);
    try {
      const r = await api<Result>("/api/broker/trade", { json: { ...f, preview: true, idempotencyKey: key } });
      setRes(r);
      setStage(r.ok ? "review" : "edit");
    } catch (e) {
      setRes({ ok: false, code: "ERR", message: (e as Error).message });
    }
    setBusy(false);
  };
  const submit = async (confirmDuplicate = false) => {
    setBusy(true);
    try {
      const r = await api<Result>("/api/broker/trade", { json: { ...f, idempotencyKey: key, confirmDuplicate } });
      setRes(r);
      if (r.ok) setStage("done");
      else setStage(r.code === "DUPLICATE_SUSPECT" ? "review" : "edit");
      if (!r.ok && r.code !== "DUPLICATE_SUSPECT") setKey(newKey()); // a corrected slip is a new submission
    } catch (e) {
      // network trouble: keep the same key so a retry cannot register the slip twice
      setRes({ ok: false, code: "NETWORK", message: `${(e as Error).message}. Press the button again: the slip will not be registered twice.` });
    }
    setBusy(false);
  };
  const next = () => {
    setF(blank);
    setKey(newKey());
    setStage("edit");
    setRes(null);
  };

  return (
    <div className="min-h-screen pb-12">
      <Brand
        eventName={data.eventName}
        sub={`${data.deskName} broker`}
        right={
          <>
            {data.competitionStatus !== "setup" && <PhaseBadge no={data.phase.no} status={data.phase.status} secondsLeft={data.phase.secondsLeft} finished={data.competitionStatus === "finished"} />}
            <LiveDot connected={connected} />
            <a href="/rules" target="_blank" rel="noreferrer" className="text-sm text-muted hover:text-ink">
              Rulebook
            </a>
            <SignOut />
          </>
        }
      />
      <BlackSwanOverlay swan={data.swan} storageKey={`desk-${data.desk ?? "all"}`} />
      <main className="mx-auto grid max-w-[1500px] gap-4 px-4 py-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-4">
          {data.swanArmed && <Notice tone="down">Black swan in progress: stop and hand back any slip you have not registered. Entries are closed until the organiser resumes.</Notice>}
          {!open && !data.swanArmed && (
            <Notice tone="warn">
              {data.tradingLocked
                ? "All transactions are locked by the organiser."
                : data.competitionStatus !== "live"
                  ? data.competitionStatus === "finished"
                    ? "The competition is over."
                    : "The competition has not started."
                  : `Trading is closed: Phase ${data.phase.no} is ${data.phase.status.replace(/_/g, " ")}. Slips cannot be registered now.`}
            </Notice>
          )}
          <Panel title="Register a trade slip" tone={stage === "done" ? "gold" : undefined}>
            {stage === "done" && res?.ok ? (
              <div className="text-center">
                <div className="text-sm text-muted">{res.replayed ? "Already registered" : "Trade registered"}</div>
                <div className="num font-display mt-2 text-6xl text-gold-soft">{res.ticket}</div>
                <p className="mt-2 text-sm">Write this ticket number on both slips and stamp them.</p>
                <p className="mx-auto mt-3 max-w-md text-sm text-muted">{res.message}</p>
                <Btn kind="primary" className="mt-5" onClick={next}>
                  Next slip
                </Btn>
              </div>
            ) : (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (stage === "edit") review();
                  else submit(res?.code === "DUPLICATE_SUSPECT");
                }}
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="buyer">Buyer name</label>
                    <select id="buyer" value={f.buyerId} onChange={(e) => set("buyerId", e.target.value)} required>
                      <option value="">Choose the buying team</option>
                      {data.teams.map((t) => (
                        <option key={t.id} value={t.id} disabled={String(t.id) === f.sellerId}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="seller">Seller name</label>
                    <select id="seller" value={f.sellerId} onChange={(e) => set("sellerId", e.target.value)} required>
                      <option value="">Choose the selling team</option>
                      {data.teams.map((t) => (
                        <option key={t.id} value={t.id} disabled={String(t.id) === f.buyerId}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <fieldset>
                  <legend className="mb-1 text-[0.8rem] text-muted">Asset ticked on the slip</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {data.assets.map((a) => (
                      <label
                        key={a.id}
                        className={cx(
                          "m-0 flex cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm",
                          f.assetId === String(a.id) ? "border-gold bg-gold/10 text-ink" : "border-rule text-ink hover:border-muted",
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <input type="radio" name="asset" className="w-auto" checked={f.assetId === String(a.id)} onChange={() => set("assetId", String(a.id))} />
                          {a.name}
                        </span>
                        <span className="num text-xs text-muted">{formatNum(a.lastTraded)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="lots">Quantity (lots)</label>
                    <input id="lots" inputMode="numeric" className="num" value={f.lots} onChange={(e) => set("lots", e.target.value.replace(/[^\d]/g, ""))} required />
                    {asset && <div className="mt-1 text-xs text-muted">{asset.lotLabel}</div>}
                  </div>
                  <div>
                    <label htmlFor="price">Price per unit (₹)</label>
                    <input id="price" inputMode="decimal" className="num" value={f.price} onChange={(e) => set("price", e.target.value.replace(/[^\d.]/g, ""))} required />
                    {asset && (
                      <div className="mt-1 text-xs text-muted">
                        {asset.quoteUnit}. Allowed {asset.low ? `${formatNum(asset.low)} to ${formatNum(asset.high)}` : "-"}
                      </div>
                    )}
                  </div>
                </div>
                {value !== null && (
                  <div className="flex items-baseline justify-between rounded-md bg-night px-3 py-2">
                    <span className="text-sm text-muted">Trade value</span>
                    <span className="num text-lg font-semibold">{formatINR(value)}</span>
                  </div>
                )}
                {res && !res.ok && (
                  <Notice tone={res.code === "DUPLICATE_SUSPECT" ? "warn" : "down"}>
                    <div className="font-semibold">{res.code === "DUPLICATE_SUSPECT" ? "Possible duplicate" : "Rejected"}</div>
                    <div>{res.message}</div>
                    {res.code !== "DUPLICATE_SUSPECT" && <div className="mt-1 text-xs text-muted">Nothing changed. Correct the details with the teams and check again, or hand the slip back.</div>}
                  </Notice>
                )}
                {stage === "review" && res?.ok && (
                  <Notice tone="up">
                    <div className="font-semibold">Check against the slip</div>
                    <div className="mt-1">
                      {team(f.buyerId)} buys {f.lots} lots of {asset?.name} from {team(f.sellerId)} at {formatINR(f.price)} per unit, value {formatINR(res.value ?? value ?? 0)}.
                    </div>
                  </Notice>
                )}
                <div className="flex flex-wrap gap-2">
                  {stage === "edit" ? (
                    <Btn type="submit" kind="primary" disabled={!filled || busy || !open}>
                      {busy ? "Checking" : "Check slip"}
                    </Btn>
                  ) : (
                    <>
                      <Btn type="submit" kind="primary" disabled={busy || !open}>
                        {busy ? "Registering" : res?.code === "DUPLICATE_SUSPECT" ? "Register as a separate trade" : "Register trade"}
                      </Btn>
                      <Btn onClick={() => setStage("edit")}>Edit details</Btn>
                    </>
                  )}
                  <Btn kind="ghost" onClick={next}>
                    Clear
                  </Btn>
                </div>
              </form>
            )}
          </Panel>

          <Panel title="Desk prices">
            <table className="grid-t">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th className="r">Last traded</th>
                  <th className="r">Allowed range</th>
                  <th className="r">Position limit</th>
                </tr>
              </thead>
              <tbody>
                {data.assets.map((a) => (
                  <tr key={a.id}>
                    <td>
                      {a.name}
                      {a.hitBySwan && (
                        <span className="ml-2">
                          <Pill tone="down">Black swan</Pill>
                        </span>
                      )}
                      <div className="text-xs text-muted">{a.quoteUnit}</div>
                    </td>
                    <td className="r num">{formatNum(a.lastTraded)}</td>
                    <td className="r num text-sm whitespace-nowrap">{a.low ? `${formatNum(a.low)} to ${formatNum(a.high)}` : "-"}</td>
                    <td className="r num">{a.positionLimit} lots</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title={`Tickets this phase`} action={<span className="text-xs text-muted">{data.tickets.filter((t) => t.status === "executed").length} registered</span>}>
            {data.tickets.length === 0 ? (
              <p className="text-sm text-muted">No tickets yet in Phase {data.phase.no}.</p>
            ) : (
              <div className="max-h-[60vh] overflow-auto">
                <table className="grid-t">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Time</th>
                      <th>Asset</th>
                      <th>Buyer</th>
                      <th>Seller</th>
                      <th className="r">Lots</th>
                      <th className="r">Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tickets.map((t) => (
                      <tr key={t.id} className={t.status === "reversed" ? "text-muted line-through" : ""}>
                        <td className="num font-semibold">{t.ticket}</td>
                        <td className="num">{formatTime(t.at)}</td>
                        <td>{t.asset}</td>
                        <td>{t.buyer}</td>
                        <td>{t.seller}</td>
                        <td className="r num">{t.lots}</td>
                        <td className="r num">{formatNum(t.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
          <Panel title="Rejected slips this phase">
            {data.rejected.length === 0 ? (
              <p className="text-sm text-muted">None.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.rejected.map((r) => (
                  <li key={r.id} className="border-l-2 border-down/60 pl-3">
                    <div className="text-muted">
                      {formatTime(r.at)} | {r.buyer ?? "?"} buys {r.lots} {r.asset ?? "?"} from {r.seller ?? "?"} at {r.price}
                    </div>
                    <div>{r.message}</div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </main>
    </div>
  );
}
