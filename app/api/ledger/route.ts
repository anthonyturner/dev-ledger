import { LedgerError } from "../../../lib/domain/errors";
import { getLedger } from "../../../lib/server/ledger";
import { checkAccess } from "../../../lib/server/access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

function deny(decision: { status: number; error: string }) {
  return Response.json({ error: decision.error }, { status: decision.status, headers });
}

export async function GET(request: Request) {
  const access = await checkAccess(request, false);
  if (!access.allowed) return deny(access);
  try {
    return Response.json(await (await getLedger()).readState(), { headers });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "The invoice database could not be opened." }, { status: 500, headers });
  }
}

export async function POST(request: Request) {
  const access = await checkAccess(request, true);
  if (!access.allowed) return deny(access);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return Response.json({ error: "Expected a JSON request." }, { status: 415, headers });
  try {
    const raw = await request.text();
    if (raw.length > 10_000) return Response.json({ error: "Request too large." }, { status: 413, headers });
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new LedgerError("Invalid request.");
    return Response.json(await (await getLedger()).execute(input), { headers });
  } catch (error) {
    const invalid = error instanceof LedgerError || error instanceof SyntaxError;
    if (!invalid) console.error(error);
    return Response.json({ error: error instanceof LedgerError ? error.message : invalid ? "Invalid request." : "The change could not be saved." }, { status: invalid ? 400 : 500, headers });
  }
}

