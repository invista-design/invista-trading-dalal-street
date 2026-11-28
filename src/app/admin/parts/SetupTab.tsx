"use client";
import { useState } from "react";
import { formatNum, formatPct } from "@/lib/format";
import { Btn, Notice, Panel, Pill } from "@/components/ui";
import { useAdmin, usePart } from "./common";
import type { AdminCore } from "./types";

interface Setup {
  assets: {
    id: number;
    name: string;
    fullName: string;
    deskName: string;
    sector: string;
    quoteUnit: string;
    unitsPerLot: string;
    lotLabel: string;
    phase1Opening: string;
    lotPrice: string;
    positionLimit: number;
    limitOverride: number | null;
  }[];
}

const pct = (v: string) => String(Math.round(Number(v) * 1e6) / 1e4);

export default function SetupTab({ d }: { d: AdminCore }) {
  const { data } = usePart<Setup>("/api/admin?part=setup", d.version);
  return (
    <div className="space-y-4">
      <Rules d={d} />
      {data && <Assets d={d} setup={data} />}
      <Swans d={d} />
    </div>
  );
}

function Rules({ d }: { d: AdminCore }) {
  const { act } = useAdmin();
  const s = d.settings;
  const init = {
    eventName: s.eventName,
    circuitPct: pct(s.circuitPct),
    circuitBase: String(s.circuitBase),
    newsWeight: pct(s.newsWeight),
    tradingWeight: pct(s.tradingWeight),
    minPriceSettingValue: s.minPriceSettingValue,
    positionLimitPct: pct(s.positionLimitPct),
    phaseMinutes: String(s.phaseMinutes),
  };
  const [f, setF] = useState(init);
  const changed = (Object.keys(init) as (keyof typeof init)[]).filter((k) => f[k] !== init[k]);
  const sum = Number(f.newsWeight) + Number(f.tradingWeight);
  const field = (k: keyof typeof init, label: string, hint: string, suffix?: string) => (
    <div>
      <label htmlFor={k}>{label}</label>
      <div className="flex items-center gap-2">
        <input id={k} className="num" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        {suffix && <span className="text-sm text-muted">{suffix}</span>}
      </div>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </div>
  );
  return (
    <Panel
      title="Trading rules and price formula"
      action={
        <Btn
          kind="primary"
          disabled={!changed.length}
          onClick={async () => {
            const out: Record<string, unknown> = {};
            for (const k of changed) {
              if (["circuitPct", "newsWeight", "tradingWeight", "positionLimitPct"].includes(k)) out[k] = Number(f[k]) / 100;
              else if (k === "circuitBase" || k === "phaseMinutes") out[k] = Number(f[k]);
              else out[k] = f[k];
            }
            await act("updateSettings", { settings: out });
          }}
        >
          Save {changed.length ? `${changed.length} change${changed.length > 1 ? "s" : ""}` : ""}
        </Btn>
      }
    >
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        {field("circuitPct", "Circuit band", "A slip priced outside this band is rejected. Same band for every asset.", "%")}
        <div>
          <label htmlFor="circuitBase">Band centred on</label>
          <select id="circuitBase" value={f.circuitBase} onChange={(e) => setF({ ...f, circuitBase: e.target.value })}>
            <option value="1">Phase opening price, moved by a black swan (fixed band)</option>
            <option value="2">Last traded price (moving band)</option>
          </select>
          <p className="mt-1 text-xs text-muted">The model default is the fixed band, as on a stock exchange.</p>
        </div>
        {field("positionLimitPct", "Position limit", "Largest share of all the lots of 1 asset that 1 team may hold.", "%")}
        {field("minPriceSettingValue", "Smallest trade value that sets the price", "0 means every valid trade updates the last traded price.", "₹")}
        {field("newsWeight", "News weight", "Share of the news effect in the next opening price.", "%")}
        {field("tradingWeight", "Trading weight", "Share of the trading move in the next opening price.", "%")}
        {field("phaseMinutes", "Phase clock", "Countdown shown on every screen. Trading never stops by itself.", "minutes")}
        {field("eventName", "Event name", "Shown on every page and on the board.")}
      </div>
      {Math.abs(sum - 100) > 0.0001 && <Notice tone="warn">News weight plus trading weight is {sum}%. The model normally uses 100%.</Notice>}
      <p className="mt-4 text-xs text-muted">
        Rules that decide whether a slip is valid can be changed only while trading is paused or closed, so every slip in a phase is checked the same way. Every change is logged.
      </p>
      <label className="mt-3 flex items-center gap-2 text-sm text-ink">
        <input type="checkbox" className="w-auto" checked={s.tickerShowsTeams} onChange={(e) => act("updateSettings", { settings: { tickerShowsTeams: e.target.checked } })} />
        Show team names in the board ticker
      </label>
      <label className="mt-2 flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          className="w-auto"
          checked={s.equityDesksShared}
          disabled={s.competitionStatus !== "setup"}
          onChange={(e) => act("updateSettings", { settings: { equityDesksShared: e.target.checked } })}
        />
        Both equity desks register all 6 stocks (the Commodity Desk keeps the 4 commodities)
      </label>
      <p className="mt-1 text-xs text-muted">
        {s.competitionStatus === "setup"
          ? "Switch it off to make each stock go to its own desk only, as in the model. This can be changed only before the competition starts."
          : "Fixed for this competition. It can be changed after a reset, before the next start."}
      </p>
    </Panel>
  );
}

function Assets({ d, setup }: { d: AdminCore; setup: Setup }) {
  const { act } = useAdmin();
  const editable = d.settings.competitionStatus === "setup";
  const [edit, setEdit] = useState<Record<number, { phase1Opening?: string; positionLimitOverride?: string }>>({});
  return (
    <Panel title="Assets" action={<span className="text-xs text-muted">Phase 1 opening prices are fixed once the competition starts</span>}>
      <div className="overflow-x-auto">
        <table className="grid-t">
          <thead>
            <tr>
              <th>Asset</th>
              <th>Desk</th>
              <th>Price quoted as</th>
              <th>Lot</th>
              <th className="r">Phase 1 opening</th>
              <th className="r">Price per lot</th>
              <th className="r">Maximum lots per team</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {setup.assets.map((a) => {
              const e = edit[a.id] ?? {};
              const dirty = e.phase1Opening !== undefined || e.positionLimitOverride !== undefined;
              return (
                <tr key={a.id}>
                  <td>
                    <div className="font-medium">{a.name}</div>
                    <div className="text-xs text-muted">{a.sector}</div>
                  </td>
                  <td className="text-muted">{a.deskName}</td>
                  <td>{a.quoteUnit}</td>
                  <td>{a.lotLabel}</td>
                  <td className="r">
                    {editable ? (
                      <input className="num w-32 text-right" value={e.phase1Opening ?? a.phase1Opening} onChange={(x) => setEdit({ ...edit, [a.id]: { ...e, phase1Opening: x.target.value } })} aria-label="Phase 1 opening" />
                    ) : (
                      <span className="num">{formatNum(a.phase1Opening)}</span>
                    )}
                  </td>
                  <td className="r num text-muted">{formatNum(a.lotPrice)}</td>
                  <td className="r">
                    <input
                      className="num w-20 text-right"
                      placeholder={String(a.positionLimit)}
                      value={e.positionLimitOverride ?? (a.limitOverride === null ? "" : String(a.limitOverride))}
                      onChange={(x) => setEdit({ ...edit, [a.id]: { ...e, positionLimitOverride: x.target.value.replace(/\D/g, "") } })}
                      aria-label="Maximum lots"
                    />
                    <div className="mt-1 text-xs text-muted">{a.limitOverride === null ? "From the position limit %" : "Set by hand"}</div>
                  </td>
                  <td>
                    <Btn kind={dirty ? "primary" : "default"} disabled={!dirty} onClick={async () => (await act("updateAsset", { assetId: a.id, fields: e })) && setEdit({ ...edit, [a.id]: {} })}>
                      Save
                    </Btn>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">Leave the maximum blank to use the position limit % of all the lots of the asset, rounded down, as printed on the portfolio cards.</p>
    </Panel>
  );
}

function Swans({ d }: { d: AdminCore }) {
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      {d.swans.map((b) => (
        <SwanSetup key={`${b.phase}-${b.status}-${b.name}-${b.readAloud}-${JSON.stringify(b.impacts)}`} d={d} b={b} />
      ))}
    </div>
  );
}

export function SwanSetup({ d, b }: { d: AdminCore; b: AdminCore["swans"][number] }) {
  const { act } = useAdmin();
  const locked = b.status !== "not_fired"; // impacts only
  const [f, setF] = useState({ name: b.name, readAloud: b.readAloud, realEvent: b.realEvent, source: b.source });
  const [imp, setImp] = useState<Record<string, string>>(Object.fromEntries(d.market.map((m) => [m.id, pct(b.impacts[m.id] ?? "0")])));
  return (
    <Panel title={`Phase ${b.phase} black swan`} action={<Pill tone={b.status === "fired" ? "down" : b.status === "armed" ? "warn" : "plain"}>{b.status === "not_fired" ? "Not fired" : b.status === "armed" ? "Armed" : "Fired"}</Pill>}>
      <form
        className="space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          await act("saveBlackSwan", { phase: b.phase, ...f, impacts: Object.fromEntries(Object.entries(imp).map(([k, v]) => [k, String(Number(v || 0) / 100)])) });
        }}
      >
        <div>
          <label>Event name</label>
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </div>
        <div>
          <label>Read aloud</label>
          <textarea rows={3} value={f.readAloud} onChange={(e) => setF({ ...f, readAloud: e.target.value })} />
        </div>
        <div>
          <label>Real event (organisers only)</label>
          <textarea rows={2} value={f.realEvent} onChange={(e) => setF({ ...f, realEvent: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          {d.market.map((m) => (
            <div key={m.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm">{m.name}</span>
              <input disabled={locked} className="num w-20 text-right" value={imp[m.id]} onChange={(e) => setImp({ ...imp, [m.id]: e.target.value })} aria-label={`${m.name} impact %`} />
              <span className="text-xs text-muted">%</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-muted">0 means the asset is not hit. Reference price after the black swan = phase opening × (1 + impact), rounded to 2 decimals.</p>
        <Btn type="submit">Save black swan</Btn>
        {locked && (
          <p className="text-xs text-muted">
            The black swan is {b.status}, so its impacts are locked{b.status === "fired" ? `: ${Object.values(b.impacts).filter((v) => Number(v)).map((v) => formatPct(v)).join(", ")}` : ""}. The wording can still be edited.
          </p>
        )}
      </form>
    </Panel>
  );
}
