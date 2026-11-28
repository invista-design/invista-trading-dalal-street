"use client";
import { useEffect, useState } from "react";
import { Btn, Notice, Panel, cx } from "@/components/ui";
import { RichText } from "@/components/RichText";
import { formatTime } from "@/lib/format";
import { useAdmin, usePart } from "./common";
import type { AdminCore } from "./types";

interface Profile {
  assetId: number;
  what: string;
  moneyLabel: string;
  money: string[];
  moves: string[];
  updatedAt: string | null;
  updatedBy: string | null;
}
interface Content {
  rulebook: { title: string; body: string; updatedAt: string | null; updatedBy: string | null } | null;
  assets: { id: number; name: string; desk: string }[];
  profiles: Profile[];
}

const field = "w-full rounded-md border border-rule bg-night/60 px-3 py-2 text-sm leading-relaxed focus:border-gold focus:outline-none";

export default function ContentTab({ d }: { d: AdminCore }) {
  const { data, error } = usePart<Content>("/api/admin?part=content", d.version);
  if (!data) return <p className="text-muted">{error ?? "Loading"}</p>;
  return (
    <div className="space-y-4">
      <RulebookEditor data={data} />
      <ProfilesEditor data={data} />
    </div>
  );
}

function RulebookEditor({ data }: { data: Content }) {
  const { act, confirm } = useAdmin();
  const saved = data.rulebook;
  const [title, setTitle] = useState(saved?.title ?? "");
  const [body, setBody] = useState(saved?.body ?? "");
  const [view, setView] = useState<"edit" | "both" | "preview">("both");
  const dirty = title !== (saved?.title ?? "") || body !== (saved?.body ?? "");
  // take in a newer saved version (another organiser, or a restore) when there are no unsaved edits here
  useEffect(() => {
    if (!dirty) {
      setTitle(saved?.title ?? "");
      setBody(saved?.body ?? "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved?.title, saved?.body]);

  return (
    <Panel
      title="Participant rulebook"
      action={
        <a href="/rules" target="_blank" rel="noreferrer" className="text-sm text-muted underline hover:text-ink">
          Open the page teams see
        </a>
      }
    >
      <p className="max-w-[90ch] text-sm text-muted">
        Teams, brokers and visitors read this at /rules, linked from the home page, the team dashboard and the broker desk. Changes show to everyone the moment you save.
        Format: start a line with # for a section, ## for a subsection, - for a bullet and | for a table row (the first row is the header). Wrap words in ** to make them
        bold. Leave a blank line between paragraphs.
      </p>
      {saved?.updatedAt && (
        <p className="mt-2 text-xs text-muted">
          Last saved {new Date(saved.updatedAt).toLocaleDateString("en-IN")} at {formatTime(saved.updatedAt)}
          {saved.updatedBy ? ` by ${saved.updatedBy}` : ""}.
        </p>
      )}
      <label className="mt-4 block text-sm">
        <span className="text-muted">Title</span>
        <input className={cx(field, "mt-1")} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className="mt-4 flex gap-1" role="tablist" aria-label="Editor view">
        {(["edit", "both", "preview"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={cx("rounded-md border px-3 py-1 text-xs", view === v ? "border-gold text-ink" : "border-rule text-muted hover:text-ink")}
          >
            {v === "edit" ? "Text" : v === "both" ? "Text and preview" : "Preview"}
          </button>
        ))}
      </div>
      <div className={cx("mt-3 grid gap-4", view === "both" && "xl:grid-cols-2")}>
        {view !== "preview" && (
          <textarea
            aria-label="Rulebook text"
            className={cx(field, "h-[70vh] font-mono text-[13px]")}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            spellCheck
          />
        )}
        {view !== "edit" && (
          <div className="h-[70vh] overflow-y-auto rounded-md border border-rule bg-night/40 px-5 py-3">
            <h1 className="font-display text-3xl text-gold-soft">{title}</h1>
            <RichText text={body} />
          </div>
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Btn kind="primary" disabled={!dirty} onClick={() => act("saveRulebook", { title, body })}>
          Save rulebook
        </Btn>
        <Btn
          kind="ghost"
          disabled={!dirty}
          onClick={() => {
            setTitle(saved?.title ?? "");
            setBody(saved?.body ?? "");
          }}
        >
          Undo my changes
        </Btn>
        <Btn
          kind="danger"
          onClick={async () => {
            const ok = await confirm({
              title: "Put back the original rulebook?",
              body: "The rulebook returns to the text that came with the website. Your edits are lost, but the audit log records them.",
              confirmLabel: "Put back the original",
              danger: true,
            });
            if (ok !== null) await act("restoreRulebook");
          }}
        >
          Put back the original text
        </Btn>
        {dirty && <span className="text-sm text-warn">Unsaved changes</span>}
      </div>
    </Panel>
  );
}

function ProfilesEditor({ data }: { data: Content }) {
  const [pick, setPick] = useState(data.assets[0]?.id ?? 1);
  const asset = data.assets.find((a) => a.id === pick);
  const profile = data.profiles.find((p) => p.assetId === pick);
  return (
    <Panel title="Company and commodity profiles">
      <p className="max-w-[90ch] text-sm text-muted">
        Teams read these on the Companies tab of their dashboard. Changes show the moment you save. Write 1 point per line in the lists.
      </p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {data.assets.map((a) => (
          <button
            key={a.id}
            onClick={() => setPick(a.id)}
            className={cx("rounded-md border px-3 py-1.5 text-sm", a.id === pick ? "border-gold text-ink" : "border-rule text-muted hover:text-ink")}
          >
            {a.name}
          </button>
        ))}
      </div>
      {asset && <ProfileForm key={`${asset.id}-${profile?.updatedAt ?? "none"}`} assetId={asset.id} name={asset.name} profile={profile} />}
    </Panel>
  );
}

function ProfileForm({ assetId, name, profile }: { assetId: number; name: string; profile?: Profile }) {
  const { act, confirm } = useAdmin();
  const [what, setWhat] = useState(profile?.what ?? "");
  const [moneyLabel, setMoneyLabel] = useState(profile?.moneyLabel ?? (assetId <= 6 ? "How it makes money" : "What it is used for"));
  const [money, setMoney] = useState((profile?.money ?? []).join("\n"));
  const [moves, setMoves] = useState((profile?.moves ?? []).join("\n"));
  const lines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
  const dirty =
    what !== (profile?.what ?? "") ||
    moneyLabel !== (profile?.moneyLabel ?? moneyLabel) ||
    money !== (profile?.money ?? []).join("\n") ||
    moves !== (profile?.moves ?? []).join("\n");

  return (
    <div className="mt-5 grid gap-6 xl:grid-cols-2">
      <div className="space-y-4">
        <label className="block text-sm">
          <span className="text-muted">What it is (short description)</span>
          <textarea className={cx(field, "mt-1 h-28")} value={what} onChange={(e) => setWhat(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="text-muted">Heading of the first list</span>
          <input className={cx(field, "mt-1")} value={moneyLabel} onChange={(e) => setMoneyLabel(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="text-muted">{moneyLabel || "First list"}: 1 point per line</span>
          <textarea className={cx(field, "mt-1 h-40")} value={money} onChange={(e) => setMoney(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="text-muted">What moves the price: 1 point per line</span>
          <textarea className={cx(field, "mt-1 h-40")} value={moves} onChange={(e) => setMoves(e.target.value)} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Btn kind="primary" disabled={!dirty} onClick={() => act("saveProfile", { assetId, fields: { what, moneyLabel, money: lines(money), moves: lines(moves) } })}>
            Save profile
          </Btn>
          <Btn
            kind="danger"
            onClick={async () => {
              const ok = await confirm({
                title: `Put back the original profile of ${name}?`,
                body: "The profile returns to the text that came with the website. The audit log keeps your edited version.",
                confirmLabel: "Put back the original",
                danger: true,
              });
              if (ok !== null) await act("restoreProfile", { assetId });
            }}
          >
            Put back the original text
          </Btn>
          {dirty && <span className="text-sm text-warn">Unsaved changes</span>}
        </div>
        {profile?.updatedAt && (
          <p className="text-xs text-muted">
            Last saved {new Date(profile.updatedAt).toLocaleDateString("en-IN")} at {formatTime(profile.updatedAt)}
            {profile.updatedBy ? ` by ${profile.updatedBy}` : ""}.
          </p>
        )}
      </div>
      <div>
        <div className="mb-2 text-sm text-muted">Preview, as teams see it</div>
        <div className="rounded-lg border border-rule bg-navy/60 p-5">
          <h3 className="text-lg font-semibold">{name}</h3>
          <p className="mt-2 leading-relaxed">{what || <span className="text-muted">No description yet</span>}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <h4 className="text-sm font-semibold text-gold-soft">{moneyLabel}</h4>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
                {lines(money).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-gold-soft">What moves the price</h4>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm">
                {lines(moves).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        {!profile && <Notice tone="warn">This asset has no profile yet. Teams see nothing for it until you save one.</Notice>}
      </div>
    </div>
  );
}
