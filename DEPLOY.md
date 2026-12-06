# Deploying Dev Ledger

The hosted Dev Ledger is a private web app: Next.js on Vercel, SQLite on Turso, and sign-in with GitHub for the owner only. It installs to a phone home screen or as a Windows app from the browser.

**Do not import real records until every check in step 6 passes.**

## 1. Turso database

1. Create a Turso account at https://turso.tech and install the CLI.
2. Create the database, choosing the region closest to you:
   ```sh
   turso db create dev-ledger
   turso db show --url dev-ledger          # -> DATABASE_URL (libsql://...)
   turso db tokens create dev-ledger       # -> DATABASE_AUTH_TOKEN
   ```
3. Migrations run automatically on the first request. To run them now and see the state, put the two values in `.env.local` and run `npm run db:check`. The output includes `foreignKeys`. If it shows `0`, tell Claude: the app already checks references itself, but this should be known.

## 2. GitHub OAuth app

Go to GitHub, then **Settings → Developer settings → OAuth Apps → New OAuth App**.

- Homepage URL: `https://<your-domain>` (use the Vercel URL until you add a domain)
- Authorization callback URL: `https://<your-domain>/api/auth/callback/github`

Copy the **Client ID** into `AUTH_GITHUB_ID`. Then generate a client secret and copy it into `AUTH_GITHUB_SECRET`.

Your numeric GitHub id goes into `OWNER_GITHUB_ID`. Find it at `https://api.github.com/users/<your-login>`, in the `id` field.

## 3. Vercel project

1. Import `anthonyturner/dev-ledger` at https://vercel.com/new. The framework is detected as Next.js. In project settings, set Node.js to 24.x.
2. Add these environment variables for **Production** (and Preview, if you use preview deployments with a separate database):

| Variable | Value |
|---|---|
| `DATABASE_URL` | `libsql://dev-ledger-<org>.turso.io` |
| `DATABASE_AUTH_TOKEN` | Turso token |
| `OWNER_GITHUB_ID` | your numeric GitHub id |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | from the OAuth app |
| `AUTH_SECRET` | `npx auth secret` or `openssl rand -base64 32` |

Do **not** set `DEV_LEDGER_AUTH=local` on a hosted deployment. Leaving it unset means GitHub sign-in is required.

3. Deploy. If you add a custom domain later, update both URLs in the OAuth app.

## 4. Install on your devices

- **iPhone:** open the site in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open it in Chrome, tap ⋮, then **Install app**.
- **Windows:** open it in Edge or Chrome, then use the install icon in the address bar (or ⋯, then **Apps**, then **Install Dev Ledger**). It opens in its own window and can be pinned to the taskbar.

Nothing is cached offline. Each device signs in with GitHub and reads the same database.

## 5. Backups

- **Before anything risky, and on a regular schedule:** run `npm run db:backup` with the production `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in `.env.local`. It writes `backups/dev-ledger-<timestamp>.json` with owner-only file permissions. Keep it somewhere private, such as an encrypted drive. Never commit it; `/backups/` is git-ignored.
- **Restore:** create a new, empty Turso database, point `.env.local` at it, and run `npm run db:restore -- backups/<file>.json`. The restore refuses to run on a database that already has records, or one at a different schema version. Check the result with `npm run db:check`, then point Vercel at the restored database.
- Turso's own point-in-time restore and `turso db shell dev-ledger .dump` are a second layer. Check which your plan includes.

## 6. Access checks (required before real records)

1. Run `node scripts/verify-access.mjs https://<your-domain>`. Every line must say PASS: signed-out pages redirect, the API refuses reads, writes and forged cookies, frames are blocked, and HSTS is set.
2. Sign in with your own GitHub account. The overview should load.
3. Sign in with a **different** GitHub account, or ask someone to. It must be refused at sign-in.
4. Sign out using the link in the sidebar. Reloading the page must return you to sign-in.
5. Make a backup and restore it into a scratch database (step 5), so you know restoring works.

Only then enter real clients, work, invoices and rent.
