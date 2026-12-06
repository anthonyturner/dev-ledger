import { LedgerError } from "./errors";

/** Built-in job types offered in the work log. Custom ones are stored in the job_types table. */
export const BUILT_IN_JOB_TYPES = [
  "Front-end development",
  "Back-end development",
  "Full-stack development",
  "Database work",
  "Authentication & security",
  "API & integrations",
  "UI/UX design",
  "Bug fixes",
  "Testing & QA",
  "DevOps & deployment",
  "Performance",
  "Code review",
  "Meetings & planning",
  "Documentation",
  "Maintenance & support",
] as const;

export type JobType = { id: number; name: string };

export function isBuiltIn(name: string): boolean {
  const key = name.trim().toLowerCase();
  return BUILT_IN_JOB_TYPES.some((builtIn) => builtIn.toLowerCase() === key);
}

/** Validates a job type name: optional, at most 80 characters, single line. */
export function jobTypeName(value: unknown, required = false): string {
  const name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (required && !name) throw new LedgerError("Enter a name for the job type.");
  if (name.length > 80) throw new LedgerError("Job type names must be at most 80 characters.");
  return name;
}

/** How a work line reads on the work log and invoices: "Job type: description", or whichever one is set. */
export function workLabel(work: { job_type?: string | null; description: string }): string {
  const type = work.job_type?.trim() ?? "";
  const description = work.description.trim();
  if (type && description) return `${type}: ${description}`;
  return type || description;
}
