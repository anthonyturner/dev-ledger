# dev-ledger

A simple development invoice manager app. Imported from the local Invoice Desk prototype; the app will be renamed Dev Ledger.


Private local invoice tracker for one person. Use Node.js 24 or later.

- Run `npm ci`, then `npm run build` and `npm start`.
- Open http://127.0.0.1:3000. The server binds to localhost.
- Enter your billing name in Settings and add a client. Log hourly work or fixed-price work. An invoice uses unbilled entries in the selected calendar day, Monday-to-Sunday week, or calendar month.
- Open the draft, review it, and mark it issued. Choose **Print / save PDF** and the operating system's PDF destination to save a shareable invoice. Record invoice payments and agreed offsets against the invoice. Track money you pay toward rent in Rent payments.
- Export an invoice summary with **Export CSV** on the Invoices screen. The export is not a full database backup.
- Records live in `data/invoice-desk.sqlite` by default. To back up the database, stop the app and copy the data directory, including any SQLite sidecar files. The optional `INVOICE_DESK_DB` environment variable selects a different database path.

This build is for local use on a trusted personal computer. It binds to localhost and checks the request origin for updates. Hosted use requires a signed-in owner account, authorization and managed storage before any real records are used online.

