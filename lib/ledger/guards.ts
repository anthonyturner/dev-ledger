import type { Tx } from "../data/database";
import type { Client } from "../domain/model";
import { LedgerError } from "../domain/errors";
import { integer } from "../domain/validate";

export async function requireClient(tx: Tx, value: unknown): Promise<Client> {
  const client = await tx.get<Client>("SELECT * FROM clients WHERE id = ?", [integer(value, "client")]);
  if (!client) throw new LedgerError("Choose an existing client.");
  return client;
}
