# dev-ledger

A simple development invoice manager app. Imported from the local Invoice Desk prototype; the app will be renamed Dev Ledger.


Private local invoice tracker for one person. Use Node.js 24 or later.

- Run `npm ci`, then `npm run build` and `npm start`.
- Open http://127.0.0.1:3000. The server binds to localhost.
- Enter your billing name in Settings and add a client. Log hourly work or fixed-price work. An invoice uses unbilled entries in the selected calendar day, Monday-to-Sunday week, or calendar month.
- Open the draft, review it, and mark it issued. Choose **Print / save PDF** and the operating system's PDF destination to save a shareable invoice. Record invoice payments and agreed offsets against the invoice. Track money you pay toward rent in Rent payments.
- Export an invoice summary with **Export CSV** on the Invoices screen. The export is not a full database backup.
- Records live in `data/dev-ledger.db` by default. To back up the database, stop the app and copy the data directory, including any SQLite sidecar files.
- `DATABASE_URL` selects another SQLite file, e.g. `file:C:/Users/<you>/DevLedger/dev-ledger.db`. Migrations run automatically on first request.

## Development

- `npm test` runs the ledger tests against a throwaway database, including the worked example ($480 − $100 vehicle − $200 rent = $180).
- `npm run typecheck` and `npm run build` must pass; CI runs all three on every pull request.

## Code layout

- `lib/domain`: pure rules (money, periods, validation, status). No I/O.
- `lib/data`: the `Database` port, its libSQL adapter, and append-only migrations with database-level guards.
- `lib/ledger`: one `Command` per action and the `LedgerService` that runs each in a single write transaction.
- `lib/server`: wiring from environment variables. `app/api/ledger/route.ts` is the HTTP edge.

## Access

Copy `.env.example` to `.env.local` and fill it in. The server only listens on 127.0.0.1.

- **On the PC**: open http://127.0.0.1:3000. Loopback requests are always allowed.
- **From your phone or laptop (`DEV_LEDGER_ACCESS=tailscale`, the default)**: run `tailscale serve` on the PC to publish an HTTPS address on your tailnet. Serve adds a `Tailscale-User-Login` header (and strips any copy a client sends), and the API allows only the login in `OWNER_TAILSCALE_LOGIN`. If that is missing, remote requests fail closed (HTTP 503).
- **This PC only (`DEV_LEDGER_ACCESS=local`)**: every non-loopback request is refused.
- In every mode, changes must come from a Dev Ledger page on the same origin. The API checks access on every read and write.

