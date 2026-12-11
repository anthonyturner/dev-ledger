import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from "electron";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { LedgerServer } from "./ledger-server";
import { createMainWindow, hardenSession, settingsWindow } from "./main-window";
import { FileSettingsStore, type DesktopSettings } from "./settings-store";
import type { SaveRequest, SettingsView } from "./settings-preload";

// Composition root for the desktop app: settings → server → window.

const isPostgres = (url: string) => /^postgres(ql)?:\/\//i.test(url);
const paths = {
  // Packaged: the Next.js standalone build sits in resources/app-server. In development: .next/standalone.
  server: app.isPackaged ? join(process.resourcesPath, "app-server") : join(__dirname, "..", ".next", "standalone"),
  icon: app.isPackaged ? join(process.resourcesPath, "icon.png") : join(__dirname, "..", "public", "icons", "icon-512.png"),
  settingsPage: join(__dirname, "..", "electron", "settings.html"),
  preload: join(__dirname, "settings-preload.js"),
  localDatabase: () => join(app.getPath("userData"), "dev-ledger.db"),
  logFile: () => join(app.getPath("userData"), "logs", "server.log"),
};

const server = new LedgerServer();
let store: FileSettingsStore;
let mainWindow: BrowserWindow | null = null;
let settings: BrowserWindow | null = null;

function describe(url: string) {
  if (!isPostgres(url)) return url;
  try {
    const parsed = new URL(url);
    return `${parsed.username ? parsed.username + "@" : ""}${parsed.host}${parsed.pathname}`;
  } catch {
    return "(invalid connection string)";
  }
}

function serverEnv(current: DesktopSettings): Record<string, string> {
  const env: Record<string, string> = { DATABASE_URL: current.databaseUrl ?? "file:" + paths.localDatabase().replace(/\\/g, "/") };
  if (current.databaseUrl && current.caCertPath) env.DATABASE_CA_CERT = current.caCertPath;
  return env;
}

/** The last error the server logged, so a failed connection can say why (wrong password, unreachable host…). */
function lastServerError(): string {
  try {
    const lines = readFileSync(paths.logFile(), "utf8").split(/\r?\n/).slice(-80);
    const line = [...lines].reverse().find((text) => /error|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|password|certificate/i.test(text));
    return line ? line.trim().slice(0, 300) : "";
  } catch {
    return "";
  }
}

/** Starts the server with these settings and confirms the database opens. Returns an error message, or null. */
async function startWith(current: DesktopSettings): Promise<string | null> {
  try {
    const url = await server.start({ appDir: paths.server, env: serverEnv(current), logFile: paths.logFile() });
    const response = await fetch(url + "/api/ledger", { headers: { accept: "application/json" } });
    if (response.ok) return null;
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    return [body.error ?? `The database check failed (HTTP ${response.status}).`, lastServerError()].filter(Boolean).join("\n");
  } catch (error) {
    return [error instanceof Error ? error.message : String(error), lastServerError()].filter(Boolean).join("\n");
  }
}

async function showApp() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    mainWindow = createMainWindow(paths.icon);
    mainWindow.on("closed", () => { mainWindow = null; });
  }
  await mainWindow.loadURL(server.url);
}

function openSettings() {
  if (settings && !settings.isDestroyed()) return settings.focus();
  settings = settingsWindow(mainWindow, paths.preload, paths.settingsPage);
  settings.on("closed", () => { settings = null; });
}

function registerSettingsIpc() {
  ipcMain.handle("settings:view", (): SettingsView => {
    const current = store.load();
    return {
      current: current.databaseUrl ? describe(current.databaseUrl) : "This PC (SQLite)",
      usingLocal: !current.databaseUrl,
      caCertPath: current.caCertPath,
      localPath: paths.localDatabase(),
    };
  });
  ipcMain.handle("settings:choose-ca", async () => {
    const result = await dialog.showOpenDialog(settings ?? mainWindow!, {
      title: "Choose the Supabase SSL certificate",
      filters: [{ name: "Certificate", extensions: ["crt", "pem", "cer"] }],
      properties: ["openFile"],
    });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle("settings:save", async (_event, request: SaveRequest) => {
    const previous = store.load();
    const databaseUrl = request.keepCurrentUrl ? previous.databaseUrl : request.databaseUrl;
    if (databaseUrl && !isPostgres(databaseUrl)) return { ok: false, error: "The connection string should start with postgresql://" };
    if (request.caCertPath && !existsSync(request.caCertPath)) return { ok: false, error: "The certificate file was not found." };
    const next: DesktopSettings = { databaseUrl: databaseUrl ?? null, caCertPath: databaseUrl ? request.caCertPath : null };
    const error = await startWith(next);
    if (error) {
      await startWith(previous); // put the working setup back
      return { ok: false, error: "Could not open that database, so nothing was changed.\n" + error };
    }
    store.save(next);
    settings?.close();
    await showApp();
    return { ok: true };
  });
  ipcMain.on("settings:close", () => settings?.close());
}

function buildMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "File", submenu: [{ label: "Database settings…", click: openSettings }, { type: "separator" }, { role: "quit" }] },
    { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: "View", submenu: [{ role: "reload" }, { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }] },
    { label: "Help", submenu: [{ label: "Show server log", click: () => shell.showItemInFolder(paths.logFile()) }] },
  ]));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.anthonyturner.devledger");
    hardenSession(session.defaultSession);
    store = new FileSettingsStore(join(app.getPath("userData"), "settings.json"));
    registerSettingsIpc();
    buildMenu();
    const error = await startWith(store.load());
    await showApp().catch(() => undefined);
    if (error) {
      const choice = await dialog.showMessageBox({
        type: "error",
        title: "Dev Ledger",
        message: "Dev Ledger could not open its database.",
        detail: error,
        buttons: ["Database settings…", "Close"],
        defaultId: 0,
      });
      if (choice.response === 0) openSettings();
    }
  });

  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => { void server.stop(); });
}
