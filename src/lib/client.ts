"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    ...init,
    method: init?.method ?? (init?.json !== undefined ? "POST" : "GET"),
    headers: init?.json !== undefined ? { "Content-Type": "application/json" } : init?.headers,
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !url.includes("/api/auth/")) {
      window.location.href = window.location.pathname.startsWith("/team") ? "/login" : "/staff";
    }
    throw new ApiError(data.message ?? `Request failed (${res.status})`, res.status, data.code);
  }
  return data as T;
}

let supa: SupabaseClient | null | undefined;
function realtimeClient(): SupabaseClient | null {
  if (supa !== undefined) return supa;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  supa = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
  return supa;
}

const LIVE_CHANNEL = "market-mayhem-live";

/**
 * Loads a view and keeps it fresh. With Supabase Realtime it reloads the moment the server signals a change and
 * checks every 15 seconds in case a signal was missed; without it, it checks a tiny version endpoint every 2 seconds.
 */
export function useLive<T extends { version?: number }>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<"realtime" | "polling" | "offline">("polling");
  const version = useRef<number>(-1);
  const busy = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    if (!url) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      const d = await api<T>(url);
      version.current = Number(d.version ?? version.current);
      setData(d);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        load();
      }
    }
  }, [url]);

  useEffect(() => {
    if (!url) return;
    load();
    const rt = realtimeClient();
    let channel: ReturnType<SupabaseClient["channel"]> | null = null;
    let live = false;
    if (rt) {
      channel = rt
        .channel(LIVE_CHANNEL)
        .on("broadcast", { event: "change" }, (msg) => {
          const v = Number((msg.payload as { version?: number })?.version ?? 0);
          if (v > version.current) load();
        })
        .subscribe((status) => {
          live = status === "SUBSCRIBED";
          setConnected(live ? "realtime" : "polling");
        });
    }
    let stopped = false;
    let fails = 0;
    const tick = async () => {
      if (stopped) return;
      try {
        if (!live) {
          const v = await api<{ version: number }>("/api/version");
          fails = 0;
          setConnected((c) => (c === "offline" ? "polling" : c));
          if (v.version !== version.current) await load();
        } else await load();
      } catch {
        fails++;
        if (fails > 2) setConnected("offline");
      }
      setTimeout(tick, live ? 15000 : 2000);
    };
    const t = setTimeout(tick, 2000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      clearTimeout(t);
      window.removeEventListener("focus", onFocus);
      if (channel && rt) rt.removeChannel(channel);
    };
  }, [url, load]);

  return { data, error, reload: load, connected };
}

/** Seconds left on the phase clock, counted down locally between server updates. */
export function useCountdown(secondsLeft: number | null | undefined, running: boolean) {
  const [left, setLeft] = useState<number | null>(secondsLeft ?? null);
  const base = useRef<{ at: number; s: number | null }>({ at: Date.now(), s: secondsLeft ?? null });
  useEffect(() => {
    base.current = { at: Date.now(), s: secondsLeft ?? null };
    setLeft(secondsLeft ?? null);
  }, [secondsLeft]);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const b = base.current;
      if (b.s === null) return;
      setLeft(Math.max(0, b.s - Math.floor((Date.now() - b.at) / 1000)));
    }, 500);
    return () => clearInterval(id);
  }, [running]);
  return left;
}

export const clock = (s: number | null) => (s === null ? "" : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`);

export function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
