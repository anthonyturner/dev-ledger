import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { kinds, type State, type Client, type Invoice, type Work, type Settlement, type Rent, type Profile } from "./model";

const databasePath = process.env.INVOICE_DESK_DB || resolve("data", "invoice-desk.sqlite");
let database: DatabaseSync | undefined;

function db() {
  if (database) return database;
  mkdirSync(dirname(databasePath), { recursive: true });
  database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, rate INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY CHECK(id = 1), name TEXT NOT NULL, email TEXT NOT NULL);
    INSERT OR IGNORE INTO profile VALUES (1, '', '');
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT, client_id INTEGER NOT NULL REFERENCES clients(id),
      client_name TEXT NOT NULL, client_email TEXT NOT NULL, seller_name TEXT NOT NULL, seller_email TEXT NOT NULL,
      start TEXT NOT NULL, end TEXT NOT NULL, due TEXT NOT NULL, issued TEXT, total INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS work (
      id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), date TEXT NOT NULL,
      description TEXT NOT NULL, minutes INTEGER NOT NULL, rate INTEGER NOT NULL, amount INTEGER NOT NULL,
      invoice_id INTEGER REFERENCES invoices(id)
    );
    CREATE TABLE IF NOT EXISTS settlements (
      id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoices(id), date TEXT NOT NULL,
      kind TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS rent (
      id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id),
      date TEXT NOT NULL, amount INTEGER NOT NULL, note TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0
    );
  `);
  return database;
}

export function readState(): State {
  const conn = db();
  return {
    clients: conn.prepare("SELECT * FROM clients ORDER BY name, id").all() as Client[],
    work: conn.prepare("SELECT * FROM work ORDER BY date DESC, id DESC").all() as Work[],
    invoices: conn.prepare("SELECT *, COALESCE((SELECT SUM(amount) FROM settlements WHERE invoice_id = invoices.id), 0) AS settled FROM invoices ORDER BY id DESC").all() as Invoice[],
    settlements: conn.prepare("SELECT * FROM settlements ORDER BY date, id").all() as Settlement[],
    rent: conn.prepare("SELECT * FROM rent ORDER BY date, id").all() as Rent[],
    profile: conn.prepare("SELECT name, email FROM profile WHERE id = 1").get() as Profile,
  };
}

export class LedgerError extends Error {}

function text(value: unknown, label: string, required = true) {
  const result = typeof value === "string" ? value.trim() : "";
  if ((required && !result) || result.length > 500) throw new LedgerError(label + " must be " + (required ? "1 to 500" : "at most 500") + " characters.");
  return result;
}

function integer(value: unknown, label: string, min = 1, max = 100_000_000) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new LedgerError("Enter a valid " + label + ".");
  }
  return value;
}

function date(value: unknown, label: string) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new LedgerError("Enter a valid " + label + ".");
  const parsed = new Date(value + "T00:00:00Z");
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) throw new LedgerError("Enter a valid " + label + ".");
  return value;
}

export function change(action: Record<string, unknown>) {
  const conn = db();
  conn.exec("BEGIN IMMEDIATE");
  try {
    switch (action.type) {
      case "profile":
        conn.prepare("UPDATE profile SET name = ?, email = ? WHERE id = 1").run(text(action.name, "Your name"), text(action.email, "Your email", false));
        break;
      case "client": {
        const args = [text(action.name, "Client name"), text(action.email, "Client email", false), integer(action.rate, "hourly rate", 0)] as const;
        if (action.id) {
          const existing = conn.prepare("UPDATE clients SET name = ?, email = ?, rate = ? WHERE id = ?").run(...args, integer(action.id, "client"));
          if (!existing.changes) throw new LedgerError("Choose an existing client.");
        } else {
          conn.prepare("INSERT INTO clients(name, email, rate) VALUES (?, ?, ?)").run(...args);
        }
        break;
      }
      case "work": {
        const client = integer(action.client, "client");
        if (!conn.prepare("SELECT id FROM clients WHERE id = ?").get(client)) throw new LedgerError("Choose an existing client.");
        const minutes = action.fixed ? 0 : integer(action.minutes, "number of minutes", 1, 1440);
        const rate = action.fixed ? 0 : integer(action.rate, "hourly rate");
        const amount = action.fixed ? integer(action.amount, "fixed amount") : Math.round(minutes * rate / 60);
        if (amount < 1) throw new LedgerError("The line amount must be at least one cent.");
        const args = [client, date(action.date, "work date"), text(action.description, "Description"), minutes, rate, amount] as const;
        if (action.id) {
          const existing = conn.prepare("UPDATE work SET client_id = ?, date = ?, description = ?, minutes = ?, rate = ?, amount = ? WHERE id = ? AND invoice_id IS NULL").run(...args, integer(action.id, "work entry"));
          if (!existing.changes) throw new LedgerError("Only unbilled work can be edited.");
        } else {
          conn.prepare("INSERT INTO work(client_id, date, description, minutes, rate, amount) VALUES (?, ?, ?, ?, ?, ?)").run(...args);
        }
        break;
      }
      case "invoice": {
        const client = conn.prepare("SELECT * FROM clients WHERE id = ?").get(integer(action.client, "client")) as Client | undefined;
        if (!client) throw new LedgerError("Choose an existing client.");
        const start = date(action.start, "start date");
        const end = date(action.end, "end date");
        const due = date(action.due, "due date");
        if (start > end || end > due) throw new LedgerError("The dates must run from period start to period end to the due date.");
        const profile = conn.prepare("SELECT * FROM profile WHERE id = 1").get() as Profile;
        if (!profile.name) throw new LedgerError("Set your billing name in Settings first.");
        const items = conn.prepare("SELECT * FROM work WHERE client_id = ? AND date BETWEEN ? AND ? AND invoice_id IS NULL").all(client.id, start, end) as Work[];
        if (!items.length) throw new LedgerError("There is no unbilled work for this client in that period.");
        const invoice = conn.prepare("INSERT INTO invoices(client_id, client_name, client_email, seller_name, seller_email, start, end, due, total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(client.id, client.name, client.email, profile.name, profile.email, start, end, due, items.reduce((total, entry) => total + entry.amount, 0));
        const attach = conn.prepare("UPDATE work SET invoice_id = ? WHERE id = ?");
        for (const item of items) attach.run(invoice.lastInsertRowid, item.id);
        break;
      }
      case "issue": {
        const result = conn.prepare("UPDATE invoices SET issued = ? WHERE id = ? AND issued IS NULL").run(date(action.date, "issue date"), integer(action.id, "invoice"));
        if (!result.changes) throw new LedgerError("Only draft invoices can be issued.");
        break;
      }
      case "discard": {
        const id = integer(action.id, "invoice");
        const invoice = conn.prepare("SELECT issued FROM invoices WHERE id = ?").get(id);
        if (!invoice || invoice.issued) throw new LedgerError("Only draft invoices can be discarded.");
        conn.prepare("UPDATE work SET invoice_id = NULL WHERE invoice_id = ?").run(id);
        conn.prepare("DELETE FROM invoices WHERE id = ?").run(id);
        break;
      }
      case "settlement": {
        const id = integer(action.id, "invoice");
        const invoice = conn.prepare("SELECT *, COALESCE((SELECT SUM(amount) FROM settlements WHERE invoice_id = invoices.id), 0) AS settled FROM invoices WHERE id = ?").get(id) as Invoice | undefined;
        if (!invoice?.issued) throw new LedgerError("Issue the invoice before recording a payment or credit.");
        const kind = text(action.kind, "Payment or credit type");
        if (!Object.hasOwn(kinds, kind)) throw new LedgerError("Choose a payment or credit type.");
        const amount = integer(action.amount, "amount");
        if (amount > invoice.total - invoice.settled) throw new LedgerError("The amount exceeds the invoice balance.");
        conn.prepare("INSERT INTO settlements(invoice_id, date, kind, amount, note) VALUES (?, ?, ?, ?, ?)").run(id, date(action.date, "payment date"), kind, amount, text(action.note, "Note", kind !== "payment"));
        break;
      }
      case "rent": {
        const client = integer(action.client, "client");
        if (!conn.prepare("SELECT id FROM clients WHERE id = ?").get(client)) throw new LedgerError("Choose an existing client.");
        conn.prepare("INSERT INTO rent(client_id, date, amount, note, paid) VALUES (?, ?, ?, ?, ?)").run(client, date(action.date, "rent date"), integer(action.amount, "rent amount"), text(action.note, "Note", false), action.paid === true ? 1 : 0);
        break;
      }
      case "rent-paid": {
        const result = conn.prepare("UPDATE rent SET paid = 1, date = ? WHERE id = ? AND paid = 0").run(date(action.date, "payment date"), integer(action.id, "rent entry"));
        if (!result.changes) throw new LedgerError("Only planned rent payments can be marked paid.");
        break;
      }
      default:
        throw new LedgerError("Unknown action.");
    }
    conn.exec("COMMIT");
    return readState();
  } catch (error) {
    if (conn.isTransaction) conn.exec("ROLLBACK");
    throw error;
  }
}

