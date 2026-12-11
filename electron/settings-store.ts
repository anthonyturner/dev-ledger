import { safeStorage } from "electron";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** Where the desktop app keeps its records. A null databaseUrl means the SQLite file on this PC. */
export type DesktopSettings = {
  databaseUrl: string | null;
  /** Path to the Supabase CA certificate (.crt), for fully verified TLS. */
  caCertPath: string | null;
};

export interface SettingsStore {
  load(): DesktopSettings;
  save(settings: DesktopSettings): void;
}

type StoredSettings = { databaseUrl?: { encrypted: boolean; value: string }; caCertPath?: string | null };

/**
 * Settings in a JSON file under the user's app data folder. The connection string holds the database
 * password, so it is encrypted with the operating system's key store (DPAPI on Windows) when available.
 */
export class FileSettingsStore implements SettingsStore {
  constructor(private readonly file: string) {}

  load(): DesktopSettings {
    if (!existsSync(this.file)) return { databaseUrl: null, caCertPath: null };
    const stored = JSON.parse(readFileSync(this.file, "utf8")) as StoredSettings;
    return { databaseUrl: this.reveal(stored.databaseUrl), caCertPath: stored.caCertPath ?? null };
  }

  save(settings: DesktopSettings): void {
    const stored: StoredSettings = { caCertPath: settings.caCertPath };
    if (settings.databaseUrl) stored.databaseUrl = this.protect(settings.databaseUrl);
    mkdirSync(dirname(this.file), { recursive: true });
    const temp = this.file + ".tmp";
    writeFileSync(temp, JSON.stringify(stored, null, 2), { mode: 0o600 });
    renameSync(temp, this.file);
  }

  private protect(value: string) {
    return safeStorage.isEncryptionAvailable()
      ? { encrypted: true, value: safeStorage.encryptString(value).toString("base64") }
      : { encrypted: false, value };
  }

  private reveal(stored: StoredSettings["databaseUrl"]): string | null {
    if (!stored) return null;
    return stored.encrypted ? safeStorage.decryptString(Buffer.from(stored.value, "base64")) : stored.value;
  }
}
