#!/usr/bin/env node
// Run on the PC that hosts Dev Ledger, while it is running. Optionally pass your Tailscale HTTPS address:
//   node scripts/verify-access.mjs https://my-pc.tail1234.ts.net
import { request } from "node:http";
import { networkInterfaces } from "node:os";

const tailnet = process.argv[2]?.replace(/\/$/, "");
const port = Number(process.env.PORT || 3000);
const localOnly = process.env.DEV_LEDGER_ACCESS === "local";
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  (" + detail + ")" : ""}`);

/** Raw HTTP to 127.0.0.1 with full control of Host and identity headers (fetch can't set Host). */
function local(path, headers = {}) {
  return new Promise((resolve) => {
    const req = request({ host: "127.0.0.1", port, path, headers, timeout: 3000 }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode, body, headers: res.headers }));
    });
    req.on("error", (error) => resolve({ status: 0, body: String(error.message) }));
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.end();
  });
}

const fake = tailnet ? new URL(tailnet).host : "my-pc.tail0000.ts.net";
const pc = await local("/api/ledger");
check("Dev Ledger is running on 127.0.0.1", pc.status === 200, String(pc.status || pc.body));
const anonymous = await local("/api/ledger", { Host: fake });
check(localOnly ? "A non-PC request is refused (this-PC-only mode)" : "A tailnet request without a Tailscale identity is refused", anonymous.status === (localOnly ? 403 : 401), String(anonymous.status));
check("The refusal contains no ledger data", !anonymous.body.includes("invoices"));
const stranger = await local("/api/ledger", { Host: fake, "Tailscale-User-Login": "someone-else@example.com" });
check(localOnly ? "A non-PC request with a Tailscale identity is refused" : "Another Tailscale user is refused", stranger.status === 403, String(stranger.status));
check("Pages cannot be framed", pc.headers?.["x-frame-options"] === "DENY");

const lan = Object.values(networkInterfaces()).flat().filter((nic) => nic && nic.family === "IPv4" && !nic.internal).map((nic) => nic.address);
for (const ip of lan) {
  const reachable = await fetch(`http://${ip}:${port}/api/ledger`, { signal: AbortSignal.timeout(2000) }).then(() => true, () => false);
  check(`Not reachable from the network at ${ip}:${port}`, !reachable);
}

if (tailnet) {
  const manifest = await fetch(tailnet + "/manifest.webmanifest").catch((error) => ({ ok: false, status: error.message }));
  check("Tailscale HTTPS address serves the app (needed to install it)", manifest.ok, String(manifest.status));
  const owner = await fetch(tailnet + "/api/ledger").catch((error) => ({ status: error.message }));
  check("Your own Tailscale identity is accepted through tailscale serve", owner.status === 200, String(owner.status));
}

for (const line of results) console.log(line);
const failed = results.filter((line) => line.startsWith("FAIL")).length;
console.log(failed ? `\n${failed} check(s) failed. Do not enter real records yet.` : "\nAll checks passed.");
process.exitCode = failed ? 1 : 0;
