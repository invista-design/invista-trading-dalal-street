import { handle } from "@/server/http";
import { boardView } from "@/server/views";

export const dynamic = "force-dynamic";

export const GET = handle("public", async () => boardView());
