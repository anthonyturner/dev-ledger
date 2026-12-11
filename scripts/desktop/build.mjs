#!/usr/bin/env node
// Builds everything the Electron app needs:
//   1. Next.js in standalone mode (.next/standalone/server.js with only the node_modules it uses)
//   2. copies static assets next to it, as Next.js expects
//   3. compiles the Electron main process (electron/*.ts -> electron-dist/)
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
const run = (bin, args, env = {}) =>
  execFileSync(process.execPath, [join(root, "node_modules", ...bin), ...args], { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });

rmSync(join(root, ".next"), { recursive: true, force: true });
run(["next", "dist", "bin", "next"], ["build", "--webpack"], { DEV_LEDGER_STANDALONE: "1", NEXT_TELEMETRY_DISABLED: "1" });

const standalone = join(root, ".next", "standalone");
cpSync(join(root, ".next", "static"), join(standalone, ".next", "static"), { recursive: true });
cpSync(join(root, "public"), join(standalone, "public"), { recursive: true });
// Never ship local settings, secrets or records inside the installer.
for (const name of readdirSync(standalone)) {
  if (name.startsWith(".env") || name === "data" || name === "backups") rmSync(join(standalone, name), { recursive: true, force: true });
}
if (!existsSync(join(standalone, "server.js"))) throw new Error("Standalone build is missing server.js");

rmSync(join(root, "electron-dist"), { recursive: true, force: true });
run(["typescript", "bin", "tsc"], ["-p", "electron/tsconfig.json"]);
console.log("Desktop build ready: .next/standalone and electron-dist");
