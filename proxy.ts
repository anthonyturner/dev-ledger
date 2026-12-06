import { NextResponse } from "next/server";
import { auth } from "./auth";
import { authMode, isOwner } from "./lib/security/access";

/**
 * Sends signed-out visitors to GitHub sign-in before any page loads. This is a convenience
 * layer only: the API checks the session again on every read and write (lib/server/access.ts).
 */
export default auth((request) => {
  if (authMode(process.env.DEV_LEDGER_AUTH) === "local") return NextResponse.next();
  const githubId = (request.auth as { githubId?: string } | null)?.githubId;
  if (isOwner(githubId, process.env.OWNER_GITHUB_ID)) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  const signIn = new URL("/api/auth/signin", request.nextUrl.origin);
  signIn.searchParams.set("callbackUrl", request.nextUrl.pathname);
  return NextResponse.redirect(signIn);
});

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/).*)"],
};
