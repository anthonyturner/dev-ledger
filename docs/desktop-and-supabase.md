# Dev Ledger desktop app and Supabase

Dev Ledger now installs as a Windows desktop app: one Start-menu or desktop icon, no terminal, no scheduled task. Records can live in a SQLite file on the PC (the default) or in a Supabase Postgres database, so a future mobile app can use the same records.

## Use a separate Supabase project

Use a **new, dedicated Supabase project** for Dev Ledger. Don't put it in the RivalsPulse production project.

- A production app's database is shared with real users, so a bad migration, a heavy query or a restore on one side would affect the other.
- Backups and restores are per project. Rolling RivalsPulse back would also roll your invoices back, and the other way round.
- Connection limits and the free-tier quotas would be shared.
- Your financial records would sit next to an app other people sign in to.

The Supabase free plan allows two active projects, so a second project costs nothing.

Free projects are paused after 7 days with little database activity. A few requests a day is enough to keep one active, so daily use or the daily backup task should do it. A paused project keeps its data and can be resumed from the dashboard ([Supabase docs](https://supabase.com/docs/guides/platform/free-project-pausing)).

## How it fits together

```
Dev Ledger.exe (Electron)
 ├─ main process: settings, window, menu
 ├─ background process: the Next.js server, on a random 127.0.0.1 port (never on the network)
 └─ window: the same Dev Ledger pages as before
                │
                ▼  DATABASE_URL
   SQLite file (%APPDATA%\Dev Ledger\dev-ledger.db)   or   Supabase Postgres (Session pooler, TLS)
```

- The ledger code depends only on the `Database` port (`lib/data/database.ts`). There are two adapters: `LibsqlDatabase` (SQLite) and `PostgresDatabase`. `openDatabase()` picks one from the connection string.
- Each adapter has its own migrations with **shared ids**. Postgres migration 5 is a baseline equal to SQLite migrations 1–5, so a backup moves between the two. Every later change adds the same id to both lists.
- The guard triggers (no overpaying, no editing recorded money, append-only history, locked issued invoices, rent rules) are written in PL/pgSQL with the same messages. The whole test suite runs against both databases in CI.
- Writes from every device take one Postgres advisory lock, so they run one at a time, as they do in SQLite.
- Supabase's public Data API is shut out: every table has row level security on and no policies. Dev Ledger connects as the database owner. A future mobile app would add Supabase Auth and RLS policies for one owner, instead of opening the tables.
- The connection string, which includes the database password, is stored encrypted with Windows DPAPI (Electron `safeStorage`) in `%APPDATA%\Dev Ledger\settings.json`.

## Install the desktop app

1. Get the installer: open the repository's **Actions** tab, then the latest **Desktop installer** run, and download **Dev-Ledger-Setup** from Artifacts. Or build it on your PC with `npm ci` and `npm run desktop:dist`, which writes `release\Dev-Ledger-Setup-<version>.exe`.
2. Run it. The installer isn't code-signed, so Windows SmartScreen may warn you: choose **More info**, then **Run anyway**.
3. Open **Dev Ledger** from the Start menu or the desktop. It starts with an empty local database until you connect Supabase (below).
4. Keep the old always-on server until your records are in Supabase (below). Step 6 there turns it off.

## Move your records to Supabase

Do this once, from the repository folder on your PC.

1. **Create the project.** At https://supabase.com/dashboard/new, create a project named `dev-ledger` in a region near you. Save the database password in your password manager.
2. **Get the connection string.** Open the project and choose **Connect**. Under **Session pooler**, copy the URI. It looks like `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:5432/postgres`. Use the Session pooler: the direct connection is IPv6-only on the free plan.
3. **Get the SSL certificate (recommended).** Under **Project Settings → Database → SSL Configuration**, download the certificate and save it, for example as `C:\Users\<you>\DevLedger\supabase-ca.crt`. With it, the connection is fully verified. Without it, the connection is still encrypted but the server isn't verified.
4. **Copy the records.** Stop the old server first (`scripts\windows\stop.ps1`). In `.env.local`, keep `DATABASE_URL` pointing at your SQLite file and add:
   ```
   TARGET_DATABASE_URL=postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
   DATABASE_CA_CERT=C:/Users/<you>/DevLedger/supabase-ca.crt
   ```
   Then run:
   ```powershell
   npm run db:backup -- "D:\DevLedgerBackups"     # a safety copy first
   npm run db:copy
   ```
   `db:copy` creates the tables in Supabase, copies every record in one transaction, and checks that the row counts match. It refuses to copy into a database that already has records.
5. **Point the app at Supabase.** In Dev Ledger, open **File → Database settings…**, choose **Supabase**, paste the connection string, choose the certificate, then **Save and restart**. If the connection fails, nothing changes and the message says why (for example a wrong password).
6. **Retire the old server and keep daily backups.** In `.env.local`, set `DATABASE_URL` to the Supabase string and remove `TARGET_DATABASE_URL`. Then run:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1 -BackupOnly -BackupDir "D:\DevLedgerBackups"
   ```
   This stops and removes the always-on server task (the desktop app replaces it) and keeps a daily JSON backup of Supabase. `npm run db:check` shows the schema version and row counts. Phone access through Tailscale ends with the old server; the mobile app is the next step.

Keep the SQLite file as an archive. To go back to it, choose **This PC only** in Database settings and copy your file to `%APPDATA%\Dev Ledger\dev-ledger.db`.

## Next steps (not in this change)

- **Mobile app:** use Supabase Auth with your account only, and RLS policies on each table. The phone talks to Supabase directly, or to a small API, instead of the PC.
- **Auto-update:** electron-builder can publish to GitHub Releases and update the app on launch.
- **Code signing:** a signing certificate removes the SmartScreen warning.
