import { createClient, type Client, type InValue, type Transaction } from "@libsql/client";
import type { Database, RunResult, SqlValue, Tx } from "./database";

export type LibsqlConfig = { url: string; authToken?: string };

class LibsqlTx implements Tx {
  constructor(private readonly tx: Transaction) {}
  async get<T>(sql: string, args: SqlValue[] = []) {
    const result = await this.tx.execute({ sql, args: args as InValue[] });
    return result.rows[0] as T | undefined;
  }
  async all<T>(sql: string, args: SqlValue[] = []) {
    const result = await this.tx.execute({ sql, args: args as InValue[] });
    return result.rows as unknown as T[];
  }
  async run(sql: string, args: SqlValue[] = []): Promise<RunResult> {
    const result = await this.tx.execute({ sql, args: args as InValue[] });
    return { changes: result.rowsAffected, lastInsertRowid: Number(result.lastInsertRowid ?? 0) };
  }
}

/**
 * libSQL adapter over a local SQLite file (`file:data/dev-ledger.db`). The same code also
 * accepts a libsql:// URL if hosting is ever wanted. Writes in this process
 * are queued so two requests never hold a write transaction at once.
 */
export class LibsqlDatabase implements Database {
  private readonly client: Client;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(config: LibsqlConfig) {
    this.client = createClient({ url: config.url, authToken: config.authToken, intMode: "number", timeout: 5000 });
  }

  write<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const next = this.queue.then(() => this.run("write", fn));
    this.queue = next.catch(() => undefined);
    return next;
  }

  read<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.run("read", fn);
  }

  async exec(sql: string) {
    await this.client.executeMultiple(sql);
  }

  close() {
    this.client.close();
  }

  private async run<T>(mode: "write" | "read", fn: (tx: Tx) => Promise<T>): Promise<T> {
    const tx = await this.client.transaction(mode);
    try {
      const result = await fn(new LibsqlTx(tx));
      await tx.commit();
      return result;
    } catch (error) {
      if (!tx.closed) await tx.rollback();
      throw error;
    } finally {
      tx.close();
    }
  }
}
