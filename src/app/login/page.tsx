"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import { Btn, Notice } from "@/components/ui";

export default function TeamLogin() {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api("/api/auth/team", { json: { name, code } });
      window.location.href = "/team";
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <Link href="/" className="mb-6 flex items-center gap-3">
        <Image src="/invista-logo.png" alt="InVista" width={52} height={52} />
        <span className="font-display text-2xl text-gold-soft">Market Mayhem</span>
      </Link>
      <h1 className="text-2xl font-semibold">Team sign in</h1>
      <p className="mt-1 text-sm text-muted">Use the team name and the 3-character password the organisers gave you.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="n">Team name</label>
          <input id="n" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="c">Password</label>
          <input
            id="c"
            autoComplete="current-password"
            value={code}
            maxLength={3}
            placeholder="For example A27"
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className="num tracking-widest"
            required
          />
        </div>
        {err && <Notice tone="down">{err}</Notice>}
        <Btn type="submit" kind="primary" disabled={busy} className="w-full">
          {busy ? "Signing in" : "Sign in"}
        </Btn>
      </form>
    </main>
  );
}
