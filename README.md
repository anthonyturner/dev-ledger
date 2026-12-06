# Dev Ledger

A private work log, invoicing, payment and credit tracker, and rent schedule for one owner. It runs locally, or hosted with GitHub sign-in, and installs on a phone or Windows. Use Node.js 24 or later.

- Run `npm ci`, then `npm run build` and `npm start`.
- Open http://127.0.0.1:3000. The server binds to localhost. For local use without sign-in, set `DEV_LEDGER_AUTH=local` in `.env.local`.
- Enter your billing name in Settings and add a client. Log hourly work or fixed-price work. An invoice uses unbilled entries in the selected calendar day, Monday-to-Sunday week, or calendar month.
- Open the draft, review it, and mark it issued. Choose **Print / save PDF** and the operating system's PDF destination to save a shareable invoice. Record invoice payments and agreed offsets against the invoice. Track money you pay toward rent in Rent payments.
- Export an invoice summary with **Export CSV** on the Invoices screen. The export is not a full database backup.
- Records live in `data/dev-ledger.db` by default. To back up the database, stop the app and copy the data directory, including any SQLite sidecar files.
- `DATABASE_URL` selects another database: `file:/path/to.db` locally, or `libsql://<db>.turso.io` with `DATABASE_AUTH_TOKEN` for a hosted Turso database. Migrations run automatically on first request.

## Hosting

See [DEPLOY.md](DEPLOY.md) for Turso, the GitHub OAuth app, Vercel, installing on phone and Windows, backups, and the access checks required before real records.

## Development

- `npm test` runs the ledger tests against a throwaway database, including the worked example ($480 − $100 vehicle − $200 rent = $180).
- `npm run typecheck` and `npm run build` must pass; CI runs all three on every pull request.
- `npm run db:check`, `npm run db:backup`, `npm run db:restore -- <file>` manage the database named in `.env.local`.

## Code layout

- `lib/domain`: pure rules (money, periods, validation, status). No I/O.
- `lib/data`: the `Database` port, its libSQL adapter, and append-only migrations with database-level guards.
- `lib/ledger`: one `Command` per action and the `LedgerService` that runs each in a single write transaction.
- `lib/server`: wiring from environment variables. `app/api/ledger/route.ts` is the HTTP edge.

## Sign-in and access

Copy `.env.example` to `.env.local` and fill it in.

- **Hosted / default (`DEV_LEDGER_AUTH=github`)**: only the GitHub account whose numeric id is `OWNER_GITHUB_ID` can sign in. Every page redirects to GitHub sign-in, and the API checks the session again on every read and write, so the page redirect is never the only guard. Missing or malformed `OWNER_GITHUB_ID` fails closed (HTTP 503).
- **Local only (`DEV_LEDGER_AUTH=local`)**: no sign-in, but only requests addressed to 127.0.0.1, localhost or ::1 are served.
- In both modes, changes must come from a Dev Ledger page on the same origin.

GitHub OAuth app settings: homepage `https://<your-domain>`, callback `https://<your-domain>/api/auth/callback/github` (add a second app with `http://localhost:3000/...` for local GitHub sign-in testing).

