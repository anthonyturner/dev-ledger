import { describe, expect, it } from "vitest";
import { describeUrl, isPostgresUrl } from "../lib/data/open";
import { sslOptions, toPostgresParams } from "../lib/data/postgres";

describe("Postgres adapter", () => {
  it("numbers ? placeholders, leaving quoted text alone", () => {
    expect(toPostgresParams("SELECT * FROM t WHERE a = ? AND b = '?' AND \"c?\" = ? AND d LIKE ?")).toBe(
      "SELECT * FROM t WHERE a = $1 AND b = '?' AND \"c?\" = $2 AND d LIKE $3",
    );
  });

  it("is chosen for postgres:// URLs, and never shows the password", () => {
    expect(isPostgresUrl("postgresql://postgres.abc:pw@aws-0-us-east-1.pooler.supabase.com:5432/postgres")).toBe(true);
    expect(isPostgresUrl("file:C:/Users/me/DevLedger/dev-ledger.db")).toBe(false);
    expect(sslOptions("postgres://u:p@127.0.0.1:5432/db")).toBe(false);
    expect(sslOptions("postgresql://u:p@pooler.supabase.com:5432/postgres", "PEM")).toEqual({ ca: "PEM", rejectUnauthorized: true });
    expect(sslOptions("postgresql://u:p@pooler.supabase.com:5432/postgres")).toEqual({ rejectUnauthorized: false });
    expect(describeUrl("postgresql://postgres.abc:secret@pooler.supabase.com:5432/postgres")).toBe("postgresql://postgres.abc@pooler.supabase.com:5432/postgres");
  });
});
