#!/usr/bin/env node
// Checks a deployed Dev Ledger from the outside, signed out. Run before importing any real records:
//   node scripts/verify-access.mjs https://your-app.vercel.app
const base = process.argv[2]?.replace(/\/$/, "");
if (!base?.startsWith("https://") && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base ?? "")) { console.error("Usage: node scripts/verify-access.mjs https://<your-domain>"); process.exit(1); }
const results = [];
const check = (name, ok, detail) => results.push({ ok, line: `${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}` });

const page = await fetch(base + "/", { redirect: "manual" });
check("Signed-out page load redirects to sign-in", page.status === 307 && (page.headers.get("location") ?? "").includes("/api/auth/signin"), String(page.status));
const read = await fetch(base + "/api/ledger");
check("Signed-out API read is refused", read.status === 401, String(read.status));
const body = await read.text();
check("Refusal contains no ledger data", !body.includes("invoices") && !body.includes("clients"));
const write = await fetch(base + "/api/ledger", { method: "POST", headers: { "Content-Type": "application/json", Origin: base }, body: JSON.stringify({ type: "profile", name: "x" }) });
check("Signed-out API write is refused", write.status === 401, String(write.status));
const forged = await fetch(base + "/api/ledger", { headers: { Cookie: "__Secure-authjs.session-token=forged" } });
check("Forged session cookie is refused", forged.status === 401, String(forged.status));
check("Frames are blocked", page.headers.get("x-frame-options") === "DENY");
if (base.startsWith("https://")) check("HSTS is set", (page.headers.get("strict-transport-security") ?? "").includes("max-age"));
const manifest = await fetch(base + "/manifest.webmanifest");
check("Install manifest is served", manifest.ok, String(manifest.status));

for (const result of results) console.log(result.line);
const failed = results.filter((result) => !result.ok).length;
console.log(failed ? `\n${failed} check(s) failed. Do not import real records yet.` : "\nAll signed-out checks passed. Next: sign in as the owner, and from a second GitHub account confirm you are refused.");
process.exitCode = failed ? 1 : 0;
