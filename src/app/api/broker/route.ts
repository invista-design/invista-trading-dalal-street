import { handle } from "@/server/http";
import { brokerView } from "@/server/views";
import type { DeskCode } from "@/lib/engine/types";

export const dynamic = "force-dynamic";

export const GET = handle(["broker", "organiser"], async (actor, req) => {
  if (actor!.kind === "broker") return brokerView(actor!.desk);
  const d = new URL(req.url).searchParams.get("desk");
  return brokerView(d === "A" || d === "B" || d === "C" ? (d as DeskCode) : null);
});
