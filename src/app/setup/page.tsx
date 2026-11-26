"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { Btn, Notice } from "@/components/ui";

interface Status {
  ready: boolean;
  keyConfigured: boolean;
  databaseConnected: boolean;
}
interface Result {
  organiser: { username: string; password: string };
  brokers: { username: string; password: string; desk: string }[];
  teams: { name: string; code: string; portfolioNo: number }[];
}

const DESK = { A: "Equity Desk A", B: "Equity Desk B", C: "Commodity Desk" } as Record<string, string>;

export default function Setup() {
  const [status, setStatus] = useState<Status | null>(null);
  const [f, setF] = useState({ setupKey: "", organiserUsername: "organiser", organiserPassword: "", brokerPassword: "" });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  useEffect(() => {
    api<Status>("/api/setup").then(setStatus).catch((e) => setErr((e as Error).message));
  }, []);

  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <div className="flex items-center gap-3 print:hidden">
        <Image src="/invista-logo.png" alt="InVista" width={52} height={52} />
        <span className="font-display text-2xl text-gold-soft">Market Mayhem · Dalal Street Challenge</span>
      </div>
      <h1 className="mt-6 text-2xl font-semibold print:hidden">First-time set-up</h1>

      {!status && !err && <p className="mt-4 text-muted">Checking the database</p>}
      {err && !res && <div className="mt-4"><Notice tone="down">{err}</Notice></div>}

      {status && !res && !status.databaseConnected && (
        <div className="mt-4"><Notice tone="down">No database is connected. In Vercel, open this project, go to Storage, connect the Supabase database and redeploy.</Notice></div>
      )}
      {status && !res && status.databaseConnected && !status.keyConfigured && (
        <div className="mt-4"><Notice tone="warn">Add an environment variable named SETUP_KEY (at least 12 characters, known only to you) in the Vercel project settings, then redeploy and open this page again.</Notice></div>
      )}
      {status?.ready && !res && (
        <div className="mt-4 space-y-3">
          <Notice tone="up">This website is already set up.</Notice>
          <a href="/staff" className="inline-block rounded-md bg-gold px-4 py-2 text-sm font-medium text-night">Go to organiser sign in</a>
        </div>
      )}

      {status && status.databaseConnected && status.keyConfigured && !status.ready && !res && (
        <form
          className="mt-6 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setErr(null);
            try {
              setRes(await api<Result>("/api/setup", { json: f }));
            } catch (x) {
              setErr((x as Error).message);
            }
            setBusy(false);
          }}
        >
          <p className="text-sm text-muted">
            This creates the tables and loads the 10 assets, the 15 portfolio cards, the final News Pack and the 2 black swans. It runs once; after that this page only says the
            site is ready.
          </p>
          <div>
            <label htmlFor="k">Set-up key (the SETUP_KEY you added in Vercel)</label>
            <input id="k" type="password" value={f.setupKey} onChange={(e) => setF({ ...f, setupKey: e.target.value })} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="u">Organiser username</label>
              <input id="u" value={f.organiserUsername} onChange={(e) => setF({ ...f, organiserUsername: e.target.value })} required />
            </div>
            <div>
              <label htmlFor="p">Organiser password (at least 8 characters)</label>
              <input id="p" type="password" value={f.organiserPassword} onChange={(e) => setF({ ...f, organiserPassword: e.target.value })} required />
            </div>
          </div>
          <div>
            <label htmlFor="b">Broker password for the 3 desks (leave blank for a different random password per desk)</label>
            <input id="b" type="password" value={f.brokerPassword} onChange={(e) => setF({ ...f, brokerPassword: e.target.value })} />
          </div>
          <Btn type="submit" kind="primary" disabled={busy}>
            {busy ? "Setting up" : "Set up the website"}
          </Btn>
        </form>
      )}

      {res && (
        <div className="mt-6 space-y-5">
          <div className="print:hidden"><Notice tone="up">The website is set up. Save or print these sign-in details now: they are shown only once.</Notice></div>
          <section>
            <h2 className="font-semibold">Organiser</h2>
            <p className="num mt-1">Username {res.organiser.username}, password as you chose. Sign in at /staff.</p>
          </section>
          <section>
            <h2 className="font-semibold">Brokers (sign in at /staff)</h2>
            <table className="grid-t mt-2">
              <thead><tr><th>Desk</th><th>Username</th><th>Password</th></tr></thead>
              <tbody>
                {res.brokers.map((b) => (
                  <tr key={b.username}><td>{DESK[b.desk]}</td><td className="num">{b.username}</td><td className="num">{b.password}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
          <section>
            <h2 className="font-semibold">Teams (sign in at /login)</h2>
            <table className="grid-t mt-2">
              <thead><tr><th>Team</th><th>Portfolio</th><th>Password</th></tr></thead>
              <tbody>
                {res.teams.map((t) => (
                  <tr key={t.name}><td>{t.name}</td><td className="num">{String(t.portfolioNo).padStart(2, "0")}</td><td className="num">{t.code}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted">Rename the teams after the draw in the organiser portal. Team passwords can be changed there at any time.</p>
          </section>
          <div className="flex gap-2 print:hidden">
            <Btn onClick={() => window.print()}>Print</Btn>
            <a href="/staff" className="rounded-md bg-gold px-4 py-2 text-sm font-medium text-night">Go to organiser sign in</a>
          </div>
        </div>
      )}
    </main>
  );
}
