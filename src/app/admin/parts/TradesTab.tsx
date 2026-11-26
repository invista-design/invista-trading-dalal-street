"use client";
import { useMemo, useState } from "react";
import { formatDateTime, formatNum } from "@/lib/format";
import { Money, Panel, Pill } from "@/components/ui";
import { usePart } from "./common";
import type { AdminCore } from "./types";

interface TradesData {
  trades: {
    id: number;
    ticket: string;
    phase: number;
    desk: string;
    asset: string;
    buyer: string;
    seller: string;
    lots: number;
    price: string;
    value: string;
    afterSwan: boolean;
    setsPrice: boolean;
    status: string;
    buyerCashAfter: string;
    sellerCashAfter: string;
    by: string;
    at: string;
    reversedAt: string | null;
    reversedBy: string | null;
    reversalReason: string | null;
  }[];
  rejected: { id: number; phase: number; desk: string; asset: string | null; buyer: string | null; seller: string | null; lots: string; price: string; code: string; message: string; by: string; at: string }[];
  corrections: { id: number; phase: number; asset: string; oldPrice: string; newPrice: string; reason: string; by: string; at: string }[];
}

export default function TradesTab({ d }: { d: AdminCore }) {
  const [phase, setPhase] = useState<string>("");
  const [q, setQ] = useState("");
  const [desk, setDesk] = useState("");
  const { data, error } = usePart<TradesData>(`/api/admin?part=trades${phase ? `&phase=${phase}` : ""}`, d.version);
  const match = (s: string | null) => !q || (s ?? "").toLowerCase().includes(q.toLowerCase());
  const trades = useMemo(() => (data?.trades ?? []).filter((t) => (!desk || t.desk === desk) && (match(t.buyer) || match(t.seller) || match(t.asset) || match(t.ticket))), [data, desk, q]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <p className="text-muted">{error ?? "Loading trades"}</p>;
  const rejected = data.rejected.filter((r) => (!desk || r.desk === desk) && (match(r.buyer) || match(r.seller) || match(r.asset)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="ph">Phase</label>
          <select id="ph" className="w-36" value={phase} onChange={(e) => setPhase(e.target.value)}>
            <option value="">All phases</option>
            <option value="1">Phase 1</option>
            <option value="2">Phase 2</option>
            <option value="3">Phase 3</option>
          </select>
        </div>
        <div>
          <label htmlFor="dk">Desk</label>
          <select id="dk" className="w-44" value={desk} onChange={(e) => setDesk(e.target.value)}>
            <option value="">All desks</option>
            <option value="A">Equity Desk A</option>
            <option value="B">Equity Desk B</option>
            <option value="C">Commodity Desk</option>
          </select>
        </div>
        <div className="min-w-60 flex-1">
          <label htmlFor="q">Search team, asset or ticket</label>
          <input id="q" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex gap-2">
          {(["A", "B", "C"] as const).map((k) => (
            <a key={k} href={`/broker?desk=${k}`} target="_blank" rel="noreferrer" className="rounded-md border border-rule px-3 py-2 text-sm hover:border-gold">
              Enter at desk {k}
            </a>
          ))}
        </div>
      </div>

      <Panel title={`Registered trades (${trades.length})`}>
        <div className="max-h-[70vh] overflow-auto">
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
                <th className="r">Value</th>
                <th className="r">Buyer cash after</th>
                <th className="r">Seller cash after</th>
                <th>Entered by</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id}>
                  <td className="num font-semibold">
                    {t.ticket}
                    {t.afterSwan && <div className="text-xs font-normal text-down">After black swan</div>}
                    {!t.setsPrice && <div className="text-xs font-normal text-muted">Below the price-setting minimum</div>}
                  </td>
                  <td className="num whitespace-nowrap">{formatDateTime(t.at)}</td>
                  <td>{t.asset}</td>
                  <td>{t.buyer}</td>
                  <td>{t.seller}</td>
                  <td className="r num">{t.lots}</td>
                  <td className="r num">{formatNum(t.price)}</td>
                  <td className="r">
                    <Money value={t.value} />
                  </td>
                  <td className="r">
                    <Money value={t.buyerCashAfter} />
                  </td>
                  <td className="r">
                    <Money value={t.sellerCashAfter} />
                  </td>
                  <td className="text-muted">{t.by}</td>
                  <td>
                    <Pill tone="up">Executed</Pill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={`Rejected slips (${rejected.length})`}>
          <div className="max-h-[50vh] overflow-auto">
            <table className="grid-t">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Desk</th>
                  <th>Slip</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {rejected.map((r) => (
                  <tr key={r.id}>
                    <td className="num whitespace-nowrap">{formatDateTime(r.at)}</td>
                    <td>{r.desk}</td>
                    <td>
                      {r.buyer ?? "?"} buys {r.lots} {r.asset ?? "?"} from {r.seller ?? "?"} at {r.price}
                      <div className="text-xs text-muted">{r.by}</div>
                    </td>
                    <td>{r.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title={`Price corrections (${data.corrections.length})`}>
          {data.corrections.length === 0 ? (
            <p className="text-sm text-muted">None.</p>
          ) : (
            <table className="grid-t">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Asset</th>
                  <th className="r">From</th>
                  <th className="r">To</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {data.corrections.map((c) => (
                  <tr key={c.id}>
                    <td className="num whitespace-nowrap">{formatDateTime(c.at)}</td>
                    <td>
                      {c.asset} <span className="text-xs text-muted">Phase {c.phase}</span>
                    </td>
                    <td className="r num">{formatNum(c.oldPrice)}</td>
                    <td className="r num">{formatNum(c.newPrice)}</td>
                    <td>
                      {c.reason}
                      <div className="text-xs text-muted">{c.by}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </div>
  );
}
