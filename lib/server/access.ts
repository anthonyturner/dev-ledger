import "server-only";
import { auth } from "../../auth";
import { authMode, decideAccess, type AccessDecision } from "../security/access";

/** Applies the access policy to an incoming API request. Call it first in every ledger handler. */
export async function checkAccess(request: Request, write: boolean): Promise<AccessDecision> {
  const mode = authMode(process.env.DEV_LEDGER_AUTH);
  const session = mode === "github" ? await auth() : null;
  return decideAccess({
    mode,
    ownerId: process.env.OWNER_GITHUB_ID,
    sessionUserId: (session as { githubId?: string } | null)?.githubId,
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
    write,
  });
}
