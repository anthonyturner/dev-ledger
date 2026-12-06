/**
 * Access policy for every ledger read and write. Pure, so it can be tested without a server.
 *
 * - "github" (default, required when hosted): the request must carry a session for the one
 *   GitHub account whose numeric id is OWNER_GITHUB_ID.
 * - "local": no sign-in, but only requests addressed to this computer's loopback interface.
 *
 * Writes must also come from a page on the same origin, which blocks cross-site form posts.
 */
export type AuthMode = "github" | "local";
export type AccessRequest = {
  mode: AuthMode;
  ownerId: string | undefined;
  sessionUserId: string | undefined;
  host: string | null;
  origin: string | null;
  write: boolean;
};
export type AccessDecision = { allowed: true } | { allowed: false; status: 401 | 403 | 503; error: string };

const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);

export function authMode(value: string | undefined): AuthMode {
  return value === "local" ? "local" : "github";
}

function hostname(host: string): string | null {
  try {
    return new URL("http://" + host).hostname;
  } catch {
    return null;
  }
}

function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function decideAccess(request: AccessRequest): AccessDecision {
  if (request.mode === "local") {
    const name = request.host ? hostname(request.host) : null;
    if (!name || !loopback.has(name)) return { allowed: false, status: 403, error: "Local access only." };
  } else {
    if (!request.ownerId || !/^\d+$/.test(request.ownerId)) {
      return { allowed: false, status: 503, error: "Sign-in is not configured. Set OWNER_GITHUB_ID." };
    }
    if (!request.sessionUserId) return { allowed: false, status: 401, error: "Sign in to continue." };
    if (request.sessionUserId !== request.ownerId) return { allowed: false, status: 403, error: "This account does not have access." };
  }
  if (request.write && !sameOrigin(request.origin, request.host)) {
    return { allowed: false, status: 403, error: "Changes must come from the Dev Ledger page." };
  }
  return { allowed: true };
}

/** Whether a GitHub profile id may sign in at all. */
export function isOwner(profileId: unknown, ownerId: string | undefined): boolean {
  return Boolean(ownerId) && /^\d+$/.test(String(ownerId)) && String(profileId) === ownerId;
}
