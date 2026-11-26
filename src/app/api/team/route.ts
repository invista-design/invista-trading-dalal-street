import { handle } from "@/server/http";
import { teamView } from "@/server/views";

export const dynamic = "force-dynamic";

export const GET = handle(["team"], async (actor) => teamView((actor as { teamId: number }).teamId));
