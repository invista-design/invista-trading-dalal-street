"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/client";
import { Btn, Notice } from "@/components/ui";

export default function StaffLogin() {
  const [username, setU] = useState("");
  const [password, setP] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ kind: string }>("/api/auth/staff", { json: { username, password } });
      window.location.href = r.kind === "organiser" ? "/admin" : "/broker";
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
      <h1 className="text-2xl font-semibold">Broker and organiser sign in</h1>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="u">Username</label>
          <input id="u" autoComplete="username" value={username} onChange={(e) => setU(e.target.value)} required />
        </div>
        <div>
          <label htmlFor="p">Password</label>
          <input id="p" type="password" autoComplete="current-password" value={password} onChange={(e) => setP(e.target.value)} required />
        </div>
        {err && <Notice tone="down">{err}</Notice>}
        <Btn type="submit" kind="primary" disabled={busy} className="w-full">
          {busy ? "Signing in" : "Sign in"}
        </Btn>
      </form>
    </main>
  );
}
