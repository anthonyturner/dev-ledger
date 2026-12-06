import type { Tx } from "../data/database";
import type { Client, Invoice, Profile, Rent, Settlement, State, Work } from "../domain/model";

export async function loadState(tx: Tx): Promise<State> {
  return {
    clients: await tx.all<Client>("SELECT * FROM clients ORDER BY name, id"),
    work: await tx.all<Work>("SELECT * FROM work ORDER BY date DESC, id DESC"),
    invoices: await tx.all<Invoice>("SELECT *, COALESCE((SELECT SUM(amount) FROM settlements WHERE invoice_id = invoices.id), 0) AS settled FROM invoices ORDER BY id DESC"),
    settlements: await tx.all<Settlement>("SELECT * FROM settlements ORDER BY date, id"),
    rent: await tx.all<Rent>("SELECT * FROM rent ORDER BY date, id"),
    profile: (await tx.get<Profile>("SELECT name, email FROM profile WHERE id = 1")) ?? { name: "", email: "" },
  };
}
