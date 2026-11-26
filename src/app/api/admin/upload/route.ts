import { saveNewsDocument } from "@/server/control";
import { handle } from "@/server/http";
import { UserError } from "@/server/market";

export const dynamic = "force-dynamic";

export const POST = handle(["organiser"], async (actor, req) => {
  const form = await req.formData();
  const file = form.get("file");
  const phase = Number(form.get("phase"));
  if (!(file instanceof File)) throw new UserError("Choose a file");
  if (![1, 2, 3].includes(phase)) throw new UserError("Choose the phase");
  return saveNewsDocument(actor, phase, file.name, file.type || "application/pdf", Buffer.from(await file.arrayBuffer()));
});
