# Running Dev Ledger on your PC

> **Prefer the desktop app.** Dev Ledger now installs as a Windows app with one icon, and can keep its records in Supabase. See [docs/desktop-and-supabase.md](docs/desktop-and-supabase.md). This page covers the older setup: an always-on server plus Tailscale for phone access.

Dev Ledger runs on your Windows PC, and its data is a single SQLite file on that PC. No cloud database is involved and no public website is exposed. Your phone and laptop reach it privately through Tailscale, but only while the PC is on.

**Do not enter real records until every check in step 6 passes.**

## 1. Install and build

1. Install **Node.js 24 LTS** from https://nodejs.org and **Git**.
2. Clone the repository and build it:
   ```powershell
   git clone https://github.com/anthonyturner/dev-ledger.git $HOME\dev-ledger
   cd $HOME\dev-ledger
   npm ci
   npm run build
   ```
3. Copy `.env.example` to `.env.local` and set these values:
   - `DATABASE_URL=file:C:/Users/<you>/DevLedger/dev-ledger.db`. Keep the database **outside** the repository folder.
   - `OWNER_TAILSCALE_LOGIN`: your Tailscale login, as shown under **Users** in the Tailscale admin console.
   - To use Dev Ledger on this PC only, set `DEV_LEDGER_ACCESS=local` instead and skip step 3.
4. Run `npm run db:check`. This creates the database and prints the schema version and row counts.

## 2. Start at sign-in, with daily backups

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\install-startup.ps1 -BackupDir "D:\DevLedgerBackups"
```

This sets up two tasks for your Windows user. No administrator rights are needed.

- **Dev Ledger** starts hidden when you sign in, at http://127.0.0.1:3000, and restarts if it stops.
- **Dev Ledger backup** runs every day at 21:00. It writes `dev-ledger-<timestamp>.json` to the backup folder and keeps the newest 30. You can change this with `-BackupTime "08:30" -Keep 60`.

Logs are in `%LOCALAPPDATA%\DevLedger\logs`. To remove both tasks, run the same command with `-Uninstall`.

To update to the latest version, or just restart the server, run one of these in the repository folder:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\update.ps1                # pull, build, restart
powershell -ExecutionPolicy Bypass -File scripts\windows\update.ps1 -RestartOnly   # restart only
```

Don't use `Stop-ScheduledTask` on its own: it ends the hidden window but leaves the server running on port 3000. `scripts\windows\stop.ps1` stops it completely.

**Choose a backup folder that isn't on the same disk as the database if you can**, such as a second drive or an encrypted USB drive. The backups contain all your financial records, so keep them private.

## 3. Reach it from your phone and laptop (Tailscale)

1. Install Tailscale on the PC and on each device, and sign in to the **same** Tailscale account on all of them.
2. On the PC, publish Dev Ledger to your tailnet over HTTPS. This config stays on through reboots until you turn it off:
   ```powershell
   tailscale serve --bg 3000
   tailscale serve status        # shows https://<pc-name>.<tailnet>.ts.net
   ```
   If Tailscale asks you to enable HTTPS certificates, approve it. To stop publishing later, run `tailscale serve reset`.
3. Open the `https://<pc-name>.<tailnet>.ts.net` address on your phone. Tailscale Serve tells Dev Ledger who you are, and the app accepts only `OWNER_TAILSCALE_LOGIN`.

Don't use **Tailscale Funnel** for Dev Ledger, because Funnel makes a site public. Don't share the PC with other Tailscale users. If you ever do, they are refused anyway, since their login won't match.

## 4. Install it like an app

- **Windows:** open http://127.0.0.1:3000 (or the Tailscale address) in Edge or Chrome, then click the install icon in the address bar. You can pin it to the taskbar.
- **iPhone:** open the Tailscale address in Safari, then tap Share, then **Add to Home Screen**.
- **Android:** open the Tailscale address in Chrome, then tap ⋮, then **Install app**.

Nothing is stored offline on your devices. When the PC is off or asleep, the app on your phone shows an error until the PC is back.

## 5. Restore from a backup

1. Stop the server: run `powershell -ExecutionPolicy Bypass -File scripts\windows\stop.ps1`.
2. Point `DATABASE_URL` at a **new, empty** file, for example `file:C:/Users/<you>/DevLedger/restored.db`.
3. Run `npm run db:restore -- "D:\DevLedgerBackups\dev-ledger-<timestamp>.json"`. The restore refuses to run on a database that already has records, or one at a different schema version.
4. Run `npm run db:check` to confirm the counts. Then start the server with `Start-ScheduledTask -TaskName "Dev Ledger"`.

## 6. Access checks (required before real records)

With Dev Ledger running, open a terminal on the PC:

```powershell
npm run verify -- https://<pc-name>.<tailnet>.ts.net    # or just `npm run verify` in this-PC-only mode
```

Every line must say PASS. The script checks that:
- the app runs on 127.0.0.1;
- the app can't be reached from your home network directly;
- a request without your Tailscale identity is refused, with no data in the response;
- another Tailscale user is refused;
- pages can't be framed;
- the HTTPS address works for you.

Then:
1. Open the Tailscale address on your phone with Wi-Fi turned **off**, to confirm it works away from home.
2. Pause Tailscale on the phone. The address must stop working.
3. Make a backup and restore it into a scratch file (step 5), so you know restoring works.

Only then enter real clients, work, invoices and rent.
