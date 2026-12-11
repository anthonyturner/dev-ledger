export type SqlValue = string | number | null;
export type RunResult = { changes: number; lastInsertRowid: number };

/** The operations a command or query needs inside one transaction. */
export interface Tx {
  get<T>(sql: string, args?: SqlValue[]): Promise<T | undefined>;
  all<T>(sql: string, args?: SqlValue[]): Promise<T[]>;
  run(sql: string, args?: SqlValue[]): Promise<RunResult>;
}

/** Storage port: the ledger depends on this interface, never on a specific SQLite driver. */
export interface Database {
  /** Runs fn in a write transaction. Writes are serialized; any throw rolls back. */
  write<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Runs fn against a consistent read snapshot. */
  read<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Runs a multi-statement script outside a transaction (used by migrations). */
  exec(sql: string): Promise<void>;
  /** After rows were inserted with explicit ids (restore), lets generated ids continue past them. Not needed by SQLite. */
  syncIdSequences?(tx: Tx, tables: readonly string[]): Promise<void>;
  close(): void;
}
