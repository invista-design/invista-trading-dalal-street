import { handle } from "@/server/http";

export const dynamic = "force-dynamic";

export const GET = handle("public", async (actor) => ({ actor }));
