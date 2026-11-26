import "server-only";

/**
 * Real-time push. After every change the server sends a tiny message, { version }, on a public Supabase Realtime
 * broadcast channel. It carries no data: each screen then reloads only what its own login may see.
 * Without Supabase settings the screens fall back to polling every 2 seconds.
 */
export const LIVE_CHANNEL = "market-mayhem-live";
export const LIVE_EVENT = "change";

export async function pushChange(version: number | string, scope: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return;
  try {
    // Supabase secret keys (sb_secret_...) are not tokens: they go in the apikey header only
    const res = await fetch(`${url}/realtime/v1/api/broadcast/${LIVE_CHANNEL}/events/${LIVE_EVENT}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: key },
      body: JSON.stringify({ version: Number(version), scope }),
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) console.error("Realtime push failed", res.status, await res.text().catch(() => ""));
  } catch (e) {
    console.error("Realtime push failed", e);
  }
}
