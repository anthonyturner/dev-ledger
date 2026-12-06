import { LedgerError } from "../../../lib/domain/errors";
import { getLedger } from "../../../lib/server/ledger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
const headers = { "Cache-Control": "no-store" };

function allowed(request: Request, write = false) {
  try {
    const host = request.headers.get("host");
    if (!host || !loopback.has(new URL("http://" + host).hostname)) return false;
    if (!write) return true;
    const origin = request.headers.get("origin");
    return Boolean(origin && new URL(origin).host === host);
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  if (!allowed(request)) return Response.json({ error: "Local access only." }, { status: 403, headers });
  try {
    return Response.json(await (await getLedger()).readState(), { headers });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "The invoice database could not be opened." }, { status: 500, headers });
  }
}

export async function POST(request: Request) {
  if (!allowed(request, true)) return Response.json({ error: "Local access only." }, { status: 403, headers });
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

