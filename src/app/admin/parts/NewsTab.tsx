"use client";
import { useState } from "react";
import { formatDateTime, formatPct } from "@/lib/format";
import { Btn, Notice, Panel, Pill, cx } from "@/components/ui";
import { useAdmin, usePart } from "./common";
import type { AdminCore } from "./types";
import { SwanSetup } from "./SetupTab";

interface Setup {
  assets: { id: number; name: string }[];
  newsEffects: { phase: number; assetId: number; effect: string; storyNo: number | null; headline: string; realEvent: string; explanation: string; realMove: string; source: string }[];
  newsItems: { id: number; phase: number; number: number; headline: string; body: string; status: string; publishAt: string | null; publishedAt: string | null }[];
  intros: { phase: number; text: string }[];
  documents: { id: number; phase: number; filename: string; published: boolean; bytes: number; at: string }[];
  fairness: { gaps: { gap: string; pct: string }[]; worstPct: string };
}

export default function NewsTab({ d }: { d: AdminCore }) {
  const { data } = usePart<Setup>("/api/admin?part=setup", d.version);
  const [phase, setPhase] = useState(d.phase.no);
  const { act, confirm } = useAdmin();
  if (!data) return <p className="text-muted">Loading news</p>;
  const items = data.newsItems.filter((n) => n.phase === phase);
  const effects = data.newsEffects.filter((e) => e.phase === phase);
  const docs = data.documents.filter((x) => x.phase === phase);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[1, 2, 3].map((p) => (
          <Btn key={p} kind={p === phase ? "primary" : "default"} onClick={() => setPhase(p)}>
            Phase {p} news
          </Btn>
        ))}
        {d.settings.competitionStatus === "setup" && (
          <div className="ml-auto flex items-center gap-2 text-sm">
            <span className="text-muted">Load a news set</span>
            {[
              ["news_pack", "News Pack (final)"],
              ["workbook", "Workbook News sheet"],
            ].map(([k, l]) => (
              <Btn
                key={k}
                onClick={async () =>
                  (await confirm({ title: `Load the ${l}?`, body: "All news items and news effects of the 3 phases are replaced. Black swans, rules and portfolios stay.", confirmLabel: "Load", danger: true })) &&
                  act("loadNewsPreset", { preset: k })
                }
              >
                {l}
              </Btn>
            ))}
          </div>
        )}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title={`News teams see in Phase ${phase}`} action={<span className="text-xs text-muted">Release all drafts with Release news in the control centre</span>}>
          {data.intros.find((i) => i.phase === phase)?.text && <p className="mb-3 text-sm text-muted">{data.intros.find((i) => i.phase === phase)!.text}</p>}
          <div className="space-y-3">
            {items.map((n) => (
              <NewsItem key={`${n.id}-${n.status}-${n.headline}-${n.body.length}`} n={n} />
            ))}
            <NewsItem n={{ id: 0, phase, number: (items.at(-1)?.number ?? 0) + 1, headline: "", body: "", status: "draft", publishAt: null, publishedAt: null }} />
          </div>
          <div className="mt-5 border-t border-rule pt-4">
            <h3 className="mb-2 text-sm font-semibold">News files (PDF)</h3>
            {docs.map((x) => (
              <div key={x.id} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                <a className="underline" href={`/api/news-doc/${x.id}`} target="_blank" rel="noreferrer">
                  {x.filename}
                </a>
                <Pill tone={x.published ? "up" : "plain"}>{x.published ? "Published" : "Hidden"}</Pill>
                <Btn kind="ghost" onClick={() => act("setNewsDocument", { id: x.id, published: !x.published })}>
                  {x.published ? "Hide" : "Publish now"}
                </Btn>
                {!x.published && (
                  <Btn kind="ghost" onClick={() => act("setNewsDocument", { id: x.id, published: null })}>
                    Delete
                  </Btn>
                )}
              </div>
            ))}
            <Upload phase={phase} />
          </div>
        </Panel>

        <Panel title={`Confidential news key: Phase ${phase}`} tone="warn" action={<span className="text-xs text-muted">Never shown to teams, brokers or the board</span>}>
          <p className="mb-3 text-sm text-muted">The news effect moves the next opening price: weight {formatPct(d.settings.newsWeight, 0, false)} of it is applied. Effects lock once the phase prices are computed.</p>
          <div className="space-y-2">
            {data.assets.map((a) => {
              const e = effects.find((x) => x.assetId === a.id);
              return <EffectRow key={a.id} phase={phase} asset={a} e={e} />;
            })}
          </div>
          <div className="mt-4 rounded-md bg-night p-3 text-sm">
            <div className="font-semibold">Fairness check</div>
            <p className="mt-1 text-muted">
              If nobody trades and both black swans fire, the 15 starting portfolios stay within {formatPct(data.fairness.worstPct, 2, false)} of each other after every phase (gaps after phases 1, 2 and 3:{" "}
              {data.fairness.gaps
                .slice(1)
                .map((g) => formatPct(g.pct, 2, false))
                .join(", ")}
              ).
            </p>
          </div>
        </Panel>
      </div>
      {d.swans
        .filter((b) => b.phase === phase)
        .map((b) => (
          <SwanSetup key={`${b.phase}-${b.status}-${b.name}-${b.readAloud}-${JSON.stringify(b.impacts)}`} d={d} b={b} />
        ))}
    </div>
  );
}

function NewsItem({ n }: { n: Setup["newsItems"][number] }) {
  const { act, confirm } = useAdmin();
  const [f, setF] = useState({ ...n, publishAt: n.publishAt ? n.publishAt.slice(0, 16) : "" });
  const [open, setOpen] = useState(false);
  const isNew = n.id === 0;
  if (!open)
    return isNew ? (
      <Btn onClick={() => setOpen(true)}>Add a news item</Btn>
    ) : (
      <div className="rounded-md border border-rule p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-gold-soft">News {n.number}</span>
          <span className="font-semibold">{n.headline}</span>
          <Pill tone={n.status === "published" ? "up" : n.status === "hidden" ? "down" : n.status === "scheduled" ? "warn" : "plain"}>
            {n.status === "scheduled" ? `Scheduled ${formatDateTime(n.publishAt)}` : n.status[0].toUpperCase() + n.status.slice(1)}
          </Pill>
          <Btn kind="ghost" className="ml-auto" onClick={() => setOpen(true)}>
            Edit
          </Btn>
        </div>
        <p className="mt-1 text-sm text-muted">{n.body}</p>
      </div>
    );
  return (
    <form
      className="space-y-2 rounded-md border border-gold/50 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await act("saveNewsItem", {
          item: { id: isNew ? undefined : n.id, phase: n.phase, number: Number(f.number), headline: f.headline, body: f.body, status: f.status, publishAt: f.status === "scheduled" && f.publishAt ? new Date(f.publishAt).toISOString() : null },
        });
        if (r) setOpen(false);
      }}
    >
      <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
        <div>
          <label>Number</label>
          <input className="num" value={f.number} onChange={(e) => setF({ ...f, number: Number(e.target.value.replace(/\D/g, "") || 0) })} />
        </div>
        <div>
          <label>Headline</label>
          <input value={f.headline} onChange={(e) => setF({ ...f, headline: e.target.value })} />
        </div>
      </div>
      <div>
        <label>Text</label>
        <textarea rows={3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label>Status</label>
          <select className="w-40" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            <option value="draft">Draft (goes out with Release news)</option>
            <option value="scheduled">Scheduled</option>
            <option value="published">Published now</option>
            <option value="hidden">Hidden</option>
          </select>
        </div>
        {f.status === "scheduled" && (
          <div>
            <label>Release at</label>
            <input type="datetime-local" value={f.publishAt} onChange={(e) => setF({ ...f, publishAt: e.target.value })} />
          </div>
        )}
        <Btn type="submit" kind="primary">
          Save
        </Btn>
        <Btn onClick={() => setOpen(false)}>Cancel</Btn>
        {!isNew && n.status !== "published" && (
          <Btn kind="ghost" onClick={async () => (await confirm({ title: "Delete this news item?", body: n.headline, confirmLabel: "Delete", danger: true })) && act("deleteNewsItem", { id: n.id })}>
            Delete
          </Btn>
        )}
      </div>
    </form>
  );
}

function EffectRow({ phase, asset, e }: { phase: number; asset: { id: number; name: string }; e?: Setup["newsEffects"][number] }) {
  const { act } = useAdmin();
  const [open, setOpen] = useState(false);
  const [pct, setPct] = useState("");
  const [f, setF] = useState({ storyNo: e?.storyNo ?? "", headline: e?.headline ?? "", realEvent: e?.realEvent ?? "", explanation: e?.explanation ?? "", realMove: e?.realMove ?? "", source: e?.source ?? "" });
  const eff = Number(e?.effect ?? 0);
  return (
    <div className="rounded-md border border-rule">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2">
        <button className="text-left font-medium hover:text-gold-soft" onClick={() => setOpen(!open)} aria-expanded={open}>
          {asset.name}
        </button>
        {e?.storyNo ? <span className="text-xs text-muted">News {e.storyNo}</span> : null}
        <span className={cx("num ml-auto font-semibold", eff > 0 ? "text-up" : eff < 0 ? "text-down" : "text-muted")}>{formatPct(eff)}</span>
        <input className="num w-24" placeholder="New %" value={pct} onChange={(x) => setPct(x.target.value)} aria-label={`New news effect for ${asset.name} in %`} />
        <Btn disabled={pct === "" || Number.isNaN(Number(pct))} onClick={async () => (await act("saveNewsEffect", { phase, assetId: asset.id, fields: { effect: Number(pct) / 100 } })) && setPct("")}>
          Set
        </Btn>
      </div>
      {open && (
        <form
          className="space-y-2 border-t border-rule p-3"
          onSubmit={async (x) => {
            x.preventDefault();
            await act("saveNewsEffect", { phase, assetId: asset.id, fields: f });
          }}
        >
          <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
            <div>
              <label>News</label>
              <input className="num" value={f.storyNo} onChange={(x) => setF({ ...f, storyNo: x.target.value.replace(/\D/g, "") })} />
            </div>
            <div>
              <label>Story headline</label>
              <input value={f.headline} onChange={(x) => setF({ ...f, headline: x.target.value })} />
            </div>
          </div>
          {(
            [
              ["realEvent", "Real event"],
              ["explanation", "Why it moves this asset"],
              ["realMove", "What the price did"],
              ["source", "Source"],
            ] as const
          ).map(([k, l]) => (
            <div key={k}>
              <label>{l}</label>
              <textarea rows={k === "source" ? 1 : 2} value={f[k]} onChange={(x) => setF({ ...f, [k]: x.target.value })} />
            </div>
          ))}
          <Btn type="submit">Save notes</Btn>
        </form>
      )}
    </div>
  );
}

function Upload({ phase }: { phase: number }) {
  const { reload } = useAdmin();
  const [msg, setMsg] = useState<{ tone: "up" | "down"; text: string } | null>(null);
  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        fd.set("phase", String(phase));
        const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
        const j = await res.json().catch(() => ({}));
        setMsg({ tone: res.ok ? "up" : "down", text: j.message ?? "Upload failed" });
        if (res.ok) {
          (e.target as HTMLFormElement).reset();
          reload();
        }
      }}
    >
      <input name="file" type="file" accept="application/pdf" className="w-auto text-sm" required />
      <Btn type="submit">Upload PDF</Btn>
      {msg && (
        <div className="w-full">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
    </form>
  );
}
