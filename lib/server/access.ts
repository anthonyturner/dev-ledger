import "server-only";
import { authMode, decideAccess, type AccessDecision } from "../security/access";

/** Applies the access policy to an incoming API request. Call it first in every ledger handler. */
export function checkAccess(request: Request, write: boolean): AccessDecision {
  return decideAccess({
    mode: authMode(process.env.DEV_LEDGER_ACCESS),
    ownerLogin: process.env.OWNER_TAILSCALE_LOGIN,
    tailscaleLogin: request.headers.get("tailscale-user-login"),
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
    write,
  });
}
