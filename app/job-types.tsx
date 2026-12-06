"use client";

import { useState, type FormEvent } from "react";
import { BUILT_IN_JOB_TYPES, type JobType } from "../lib/model";
import { Field, type Act } from "./components";

/** Settings panel: lists the built-in job types and manages your custom ones. */
export function JobTypeSettings({ jobTypes, act }: { jobTypes: JobType[]; act: Act }) {
  const [removing, setRemoving] = useState<number | null>(null);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    if (await act({ type: "job-type", name: new FormData(target).get("name") })) target.reset();
  }
  async function remove(id: number) {
    if (await act({ type: "job-type-remove", id })) setRemoving(null);
  }

  return <section className="editor">
    <h2>Job types</h2>
    <p className="hint">Pick one when you log work. It shows on the work log and on invoice lines. Removing a custom type doesn&apos;t change work you&apos;ve already logged.</p>
    <form className="job-type-add" onSubmit={add}>
      <Field label="New job type"><input name="name" maxLength={80} required placeholder="e.g. Mobile app" /></Field>
      <button type="submit">Add</button>
    </form>
    <h3>Your job types</h3>
    {jobTypes.length ? <ul className="chips">{jobTypes.map((item) => <li key={item.id}>
      <span>{item.name}</span>
      {removing === item.id
        ? <><button type="button" className="text-button danger" onClick={() => remove(item.id)}>Confirm remove</button><button type="button" className="text-button" onClick={() => setRemoving(null)}>Keep</button></>
        : <button type="button" className="text-button" aria-label={`Remove ${item.name}`} onClick={() => setRemoving(item.id)}>Remove</button>}
    </li>)}</ul> : <p className="empty">None yet. Add one above, or choose &quot;New job type…&quot; when you log work.</p>}
    <h3>Built-in</h3>
    <ul className="chips">{BUILT_IN_JOB_TYPES.map((name) => <li key={name} className="builtin"><span>{name}</span></li>)}</ul>
  </section>;
}
