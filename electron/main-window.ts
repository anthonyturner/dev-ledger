import { BrowserWindow, shell, type Session } from "electron";
import { join } from "node:path";

/** Locks a session down: no permissions (camera, location, notifications…), nothing outside the app. */
export function hardenSession(session: Session) {
  session.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false));
  session.setPermissionCheckHandler(() => false);
}

/** The app window. Only the local Dev Ledger server loads inside it; other links open in the browser. */
export function createMainWindow(iconPath: string): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 500,
    show: false,
    title: "Dev Ledger",
    backgroundColor: "#0b0f17",
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  window.once("ready-to-show", () => window.show());
  const contents = window.webContents;
  const isApp = (url: string) => {
    try {
      const target = new URL(url);
      return target.hostname === "127.0.0.1" && target.protocol === "http:";
    } catch {
      return false;
    }
  };
  const openOutside = (url: string) => {
    if (/^(https?|mailto):/i.test(url)) void shell.openExternal(url);
  };
  contents.setWindowOpenHandler(({ url }) => {
    // Print previews and PDFs the app opens itself stay in a plain child window.
    if (isApp(url) || url === "about:blank" || url.startsWith("blob:")) {
      return { action: "allow", overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { sandbox: true, contextIsolation: true } } };
    }
    openOutside(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, url) => {
    if (!isApp(url)) {
      event.preventDefault();
      openOutside(url);
    }
  });
  return window;
}

export function settingsWindow(parent: BrowserWindow | null, preload: string, page: string): BrowserWindow {
  const window = new BrowserWindow({
    width: 620,
    height: 620,
    parent: parent ?? undefined,
    modal: Boolean(parent),
    title: "Dev Ledger database",
    backgroundColor: "#0b0f17",
    autoHideMenuBar: true,
    webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  void window.loadFile(page);
  return window;
}

export const resourcePath = (...parts: string[]) => join(__dirname, ...parts);
