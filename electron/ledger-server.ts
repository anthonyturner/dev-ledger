import { utilityProcess, type UtilityProcess } from "electron";
import { createWriteStream, mkdirSync, type WriteStream } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";

export type ServerOptions = {
  /** Folder holding Next.js's standalone build (server.js, .next, public). */
  appDir: string;
  /** Environment for the server: DATABASE_URL and friends. */
  env: Record<string, string>;
  logFile: string;
};

/** Runs the Dev Ledger Next.js server in a background Node process on a free loopback port. */
export class LedgerServer {
  private child: UtilityProcess | null = null;
  private log: WriteStream | null = null;
  private port = 0;

  get url() {
    return `http://127.0.0.1:${this.port}`;
  }

  async start(options: ServerOptions): Promise<string> {
    await this.stop();
    this.port = await freePort();
    mkdirSync(dirname(options.logFile), { recursive: true });
    this.log = createWriteStream(options.logFile, { flags: "a" });
    this.log.write(`\n--- ${new Date().toISOString()} starting on port ${this.port}\n`);
    const child = utilityProcess.fork(join(options.appDir, "server.js"), [], {
      cwd: options.appDir,
      stdio: "pipe",
      serviceName: "Dev Ledger server",
      env: {
        ...options.env,
        NODE_ENV: "production",
        PORT: String(this.port),
        HOSTNAME: "127.0.0.1",
        NEXT_TELEMETRY_DISABLED: "1",
        // The window is the only client, so refuse anything that isn't from this PC.
        DEV_LEDGER_ACCESS: "local",
      },
    });
    this.child = child;
    child.stdout?.pipe(this.log, { end: false });
    child.stderr?.pipe(this.log, { end: false });
    const exited = new Promise<never>((_, reject) => child.once("exit", (code) => reject(new Error(`The Dev Ledger server stopped (exit code ${code}).`))));
    await Promise.race([waitUntilUp(this.url), exited]);
    child.once("exit", () => { if (this.child === child) this.child = null; });
    return this.url;
  }

  async stop(): Promise<void> {
    const child = this.child;
    this.child = null;
    if (child) {
      const gone = new Promise<void>((resolve) => child.once("exit", () => resolve()));
      child.kill();
      await Promise.race([gone, delay(3000)]);
    }
    this.log?.end();
    this.log = null;
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("No free port."))));
    });
  });
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function waitUntilUp(url: string, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url + "/manifest.webmanifest");
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await delay(150);
  }
  throw new Error("The Dev Ledger server did not start in time.");
}
