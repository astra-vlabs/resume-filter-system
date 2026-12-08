// Desktop shell: runs the API in this process on a private localhost port and shows the UI in a window.
// Layering is unchanged: the window talks to the API over HTTP exactly as a browser would, and the
// renderer gets no Node access.

import { app, BrowserWindow, dialog, Menu, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { logError } from '../server/logic/errors';
import { startServer, type RunningServer } from '../server/start';

const APP_TITLE = 'Resume Filter System';

// Run from source, Electron would name the data folder after package.json's "name"
// (resume-filter-system); the installed app uses the product name. Use the product name in both.
app.setName(APP_TITLE);
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), APP_TITLE));

/**
 * Where data lives. Defaults to the user's app-data folder (single-computer deployment).
 * For a shared network database (blueprint §9.3), edit config.json in that folder, e.g.
 *   { "databasePath": "\\\\hr-server\\ResumeFilterDB\\ResumeFilterDB.sqlite", "backupFolder": "\\\\hr-server\\ResumeFilterDB\\backups" }
 * Environment variables RFS_DB / RFS_BACKUP_DIR / RFS_LOG_DIR override the file.
 *
 * "portal" controls the applicant self-service portal this app hosts while it is open:
 *   { "enabled": true, "port": 8090, "host": "0.0.0.0" }   (0.0.0.0 = reachable from other computers)
 */
interface PortalConfig { enabled: boolean; port: number; host: string }
interface DesktopConfig { databasePath: string; backupFolder: string; logFolder: string; portal: PortalConfig }

function loadConfig(): DesktopConfig {
  const dataDir = app.getPath('userData');
  const file = path.join(dataDir, 'config.json');
  const defaults: DesktopConfig = {
    databasePath: path.join(dataDir, 'data', 'ResumeFilterDB.sqlite'),
    backupFolder: path.join(dataDir, 'backups'),
    logFolder: path.join(dataDir, 'logs'),
    portal: { enabled: true, port: 8090, host: '0.0.0.0' },
  };
  let saved: Partial<DesktopConfig> = {};
  try {
    if (fs.existsSync(file)) {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      // Files written by older versions have no portal section; add it so it can be found and edited.
      if (!saved.portal) fs.writeFileSync(file, JSON.stringify({ ...saved, portal: defaults.portal }, null, 2));
    } else {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(defaults, null, 2));
    }
  } catch (err) {
    dialog.showErrorBox(APP_TITLE, `config.json could not be read, so the default locations are being used.\n\n${file}\n${(err as Error).message}`);
  }
  return {
    databasePath: process.env.RFS_DB ?? saved.databasePath ?? defaults.databasePath,
    backupFolder: process.env.RFS_BACKUP_DIR ?? saved.backupFolder ?? defaults.backupFolder,
    logFolder: process.env.RFS_LOG_DIR ?? saved.logFolder ?? defaults.logFolder,
    portal: { ...defaults.portal, ...saved.portal },
  };
}

let server: RunningServer | undefined;
let win: BrowserWindow | undefined;

function createWindow(url: string) {
  win = new BrowserWindow({
    title: APP_TITLE,
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    icon: path.join(app.getAppPath(), 'build', 'icon.png'),
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  win.once('ready-to-show', () => win?.show());

  // Only our own pages load inside the window; anything else opens in the default browser.
  const own = (target: string) => target.startsWith(url);
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:/.test(target)) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, target) => {
    if (!own(target)) { e.preventDefault(); if (/^https?:/.test(target)) shell.openExternal(target); }
  });

  // Login's "Exit" calls window.close(); closing the main window ends the program.
  win.on('closed', () => { win = undefined; });
  win.loadURL(url);
}

function buildMenu() {
  // The application's own menu bar (File · Applicants · …) is in the page; the native menu only
  // carries standard shortcuts. It is hidden (Alt shows it) to avoid two menu bars.
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ role: 'quit', label: 'Exit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [
      { role: 'reload' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' },
      ...(app.isPackaged ? [] : [{ role: 'toggleDevTools' } as const]),
    ] },
    { label: 'Help', submenu: [
      { label: 'Open applicant portal', click: () => {
        const url = server?.ctx.portalInfo.urls.at(-1);
        if (url) shell.openExternal(url);
        else dialog.showMessageBox({ title: APP_TITLE, message: 'The applicant portal is not running.', detail: server?.portalError ?? 'It is turned off in config.json ("portal": { "enabled": false }).' });
      } },
      { label: 'Open data folder', click: () => shell.openPath(app.getPath('userData')) },
      { label: `About ${APP_TITLE}`, click: () => dialog.showMessageBox({ title: APP_TITLE, message: APP_TITLE, detail: `Version ${app.getVersion()}\nSimbisa Brands · HR Department` }) },
    ] },
  ]));
}

if (!app.requestSingleInstanceLock()) {
  // A second launch focuses the running window instead of opening another server on the same database.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });

  process.on('uncaughtException', (err) => logError('uncaughtException', undefined, err));
  process.on('unhandledRejection', (err) => logError('unhandledRejection', undefined, err));

  app.whenReady().then(async () => {
    const cfg = loadConfig();
    process.env.RFS_LOG_DIR = cfg.logFolder;
    buildMenu();
    try {
      server = await startServer({
        dbFile: cfg.databasePath,
        backupDir: cfg.backupFolder,
        clientDir: path.join(__dirname, '..', 'client'),
        port: 0,
        portal: cfg.portal.enabled ? { port: cfg.portal.port, host: cfg.portal.host } : undefined,
      });
    } catch (err) {
      logError('startServer', 'system', err);
      dialog.showErrorBox(APP_TITLE,
        `The database could not be opened.\n\n${cfg.databasePath}\n\n${(err as Error).message}\n\n` +
        `Check that the folder exists and that you have access to it. The location is set in:\n${path.join(app.getPath('userData'), 'config.json')}`);
      app.exit(1);
      return;
    }
    createWindow(server.url);
    if (server.portalError) {
      dialog.showMessageBox({
        type: 'warning', title: APP_TITLE, message: 'The applicant portal could not start.',
        detail: `${server.portalError}\n\nHR features work as normal. To use another port, change "portal" in:\n${path.join(app.getPath('userData'), 'config.json')}`,
      });
    }
  });

  app.on('window-all-closed', () => app.quit());

  let stopping = false;
  app.on('before-quit', (e) => {
    if (!server || stopping) return;
    // Close the database cleanly before exiting.
    e.preventDefault();
    stopping = true;
    server.stop().finally(() => app.quit());
  });
}
