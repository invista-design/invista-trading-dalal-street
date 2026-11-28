import { handle } from "@/server/http";
import { rulebookView } from "@/server/views";

export const dynamic = "force-dynamic";

/** The participant rulebook is public: teams, brokers and visitors can read it without signing in. */
export const GET = handle("public", async () => rulebookView());
