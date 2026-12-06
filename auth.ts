import NextAuth from "next-auth";
import GitHub from "next-auth/providers/github";
import { isOwner } from "./lib/security/access";

/**
 * Owner sign-in with GitHub. Only the account whose numeric id is OWNER_GITHUB_ID can sign in;
 * every other account is refused at the callback, before a session exists.
 * Sessions are signed, encrypted JWT cookies (AUTH_SECRET), so no session table is needed.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [GitHub],
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  callbacks: {
    signIn({ account, profile }) {
      return account?.provider === "github" && isOwner(profile?.id, process.env.OWNER_GITHUB_ID);
    },
    jwt({ token, account, profile }) {
      if (account?.provider === "github" && profile?.id !== undefined) token.githubId = String(profile.id);
      return token;
    },
    session({ session, token }) {
      return { ...session, githubId: typeof token.githubId === "string" ? token.githubId : undefined };
    },
  },
});
