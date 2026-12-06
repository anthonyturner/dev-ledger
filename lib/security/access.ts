/**
 * Access policy for every ledger read and write. Pure, so it can be tested without a server.
 *
 * The server only listens on 127.0.0.1, so a request can arrive in two ways:
 * - from the PC itself (Host is a loopback address), or
 * - through `tailscale serve`, which proxies your tailnet's HTTPS address to 127.0.0.1 and adds a
 *   Tailscale-User-Login header for the signed-in Tailscale user. Serve removes any copy of that
 *   header sent by the client, so it cannot be spoofed from another device.
 *
 * Modes:
 * - "tailscale" (default): loopback requests are allowed; any other request must carry the
 *   Tailscale login in OWNER_TAILSCALE_LOGIN.
 * - "local": loopback requests only, even if Tailscale is running.
 *
 * Writes must also come from a page on the same origin, which blocks cross-site form posts.
 */
export type AuthMode = "tailscale" | "local";
export type AccessRequest = {
  mode: AuthMode;
  ownerLogin: string | undefined;
  tailscaleLogin: string | null;
  host: string | null;
  origin: string | null;
  write: boolean;
};
export type AccessDecision = { allowed: true } | { allowed: false; status: 401 | 403 | 503; error: string };

const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function authMode(value: string | undefined): AuthMode {
  return value === "local" ? "local" : "tailscale";
}

function hostname(host: string): string | null {
  try {
    return new URL("http://" + host).hostname;
  } catch {
    return null;
  }
}

export function isLoopbackHost(host: string | null): boolean {
  const name = host ? hostname(host) : null;
  return Boolean(name && loopback.has(name));
}

function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

const normalize = (login: string) => login.trim().toLowerCase();

export function decideAccess(request: AccessRequest): AccessDecision {
  if (!isLoopbackHost(request.host)) {
    if (request.mode === "local") return { allowed: false, status: 403, error: "Dev Ledger is set to this PC only." };
    if (!request.ownerLogin?.trim()) {
      return { allowed: false, status: 503, error: "Remote access is not configured. Set OWNER_TAILSCALE_LOGIN." };
    }
    if (!request.tailscaleLogin) return { allowed: false, status: 401, error: "Open Dev Ledger through your Tailscale address." };
    if (normalize(request.tailscaleLogin) !== normalize(request.ownerLogin)) {
      return { allowed: false, status: 403, error: "This Tailscale account does not have access." };
    }
  }
  if (request.write && !sameOrigin(request.origin, request.host)) {
    return { allowed: false, status: 403, error: "Changes must come from the Dev Ledger page." };
  }
  return { allowed: true };
}
