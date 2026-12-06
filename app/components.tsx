"use client";

import type { FormEvent, ReactNode } from "react";
import type { Client } from "../lib/model";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function Amount({ name, initial, min = "0.01" }: { name: string; initial?: number; min?: string }) {
  return <input name={name} type="number" min={min} max="1000000" step="0.01" inputMode="decimal" defaultValue={initial === undefined ? undefined : (initial / 100).toFixed(2)} required />;
}

export function ClientSelect({ clients, value, onChange }: { clients: Client[]; value?: string; onChange?: (value: string) => void }) {
  return <select name="client" value={value} onChange={onChange ? (event) => onChange(event.target.value) : undefined} required>
    <option value="">Choose a client</option>
    {clients.map((client) => <option value={client.id} key={client.id}>{client.name}</option>)}
  </select>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

export type Act = (data: Record<string, unknown>) => Promise<boolean>;
export const cents = (form: FormData, field: string) => Math.round(Number(form.get(field)) * 100);

