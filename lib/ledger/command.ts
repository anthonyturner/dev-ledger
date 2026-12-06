import type { Tx } from "../data/database";

export type Input = Record<string, unknown>;

/** One user action. Each runs inside a single write transaction. */
export interface Command {
  readonly type: string;
  execute(tx: Tx, input: Input): Promise<void>;
}
