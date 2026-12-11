import { contextBridge, ipcRenderer } from "electron";

export type SettingsView = { current: string; usingLocal: boolean; caCertPath: string | null; localPath: string };
export type SaveRequest = { databaseUrl: string | null; keepCurrentUrl: boolean; caCertPath: string | null };

/** The only bridge the settings page gets: no Node, no file system, just these four calls. */
contextBridge.exposeInMainWorld("devLedger", {
  view: (): Promise<SettingsView> => ipcRenderer.invoke("settings:view"),
  chooseCaCert: (): Promise<string | null> => ipcRenderer.invoke("settings:choose-ca"),
  save: (request: SaveRequest): Promise<{ ok: true } | { ok: false; error: string }> => ipcRenderer.invoke("settings:save", request),
  close: (): void => ipcRenderer.send("settings:close"),
});
