// Export for moving the system to a new PC, run by export.bat. Uses only Node built-ins.
//
// Writes export\Resume Filter System\ (plus a .zip of it) holding:
//   - the source, without anything start.bat rebuilds (node_modules, dist, release, ...)
//   - transfer\: a consistent snapshot of the desktop app's database and the settings that are
//     not machine-specific. start.bat on the new PC imports it once (scripts/launcher.mjs).
//
//   export.bat            source + data
//   export.bat --no-data  source only (a clean install that starts with admin / admin123)
//   export.bat --no-zip   skip the .zip

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = 'Resume Filter System';
const OUT_DIR = path.join(ROOT, 'export');
const OUT = path.join(OUT_DIR, NAME);
const USER_DATA = path.join(process.env.APPDATA ?? '', NAME);

const args = new Set(process.argv.slice(2).map((a) => a.toLowerCase()));
const NO_DATA = args.has('--no-data');
const NO_ZIP = args.has('--no-zip');

// Rebuilt or recreated on the new PC, machine-specific, or this export itself.
const SKIP_DIRS = new Set(['node_modules', 'dist', 'release', '.launcher', 'data', 'backups', 'logs', 'export', '.git', '.claude', 'transfer', 'transfer-imported']);
const SKIP_FILE = (name) => name.endsWith('.log');

class ExportError extends Error {}
const say = (line = '') => console.log(line);
const mb = (bytes) => `${(bytes / 1024 ** 2).toFixed(1)} MB`;

function copySource() {
  let files = 0;
  let bytes = 0;
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })) {
      const r = path.join(rel, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(r);
      } else if (entry.isFile() && !SKIP_FILE(entry.name)) {
        fs.mkdirSync(path.join(OUT, rel), { recursive: true });
        fs.copyFileSync(path.join(ROOT, r), path.join(OUT, r));
        files++;
        bytes += fs.statSync(path.join(ROOT, r)).size;
      }
    }
  };
  walk('');
  say(`      ${files} files, ${mb(bytes)}`);
}

/** The desktop app's settings, as electron/main.ts resolves them. */
function desktopConfig() {
  const file = path.join(USER_DATA, 'config.json');
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet: defaults */ }
  return {
    databasePath: saved.databasePath ?? path.join(USER_DATA, 'data', 'ResumeFilterDB.sqlite'),
    backupFolder: saved.backupFolder ?? path.join(USER_DATA, 'backups'),
    logFolder: saved.logFolder ?? path.join(USER_DATA, 'logs'),
    portal: saved.portal,
  };
}

/** Paths inside this PC's own data folder are dropped, so the new PC uses its own defaults.
 *  Anything else (a shared network database, say) is kept, so the new PC points at the same place. */
const isLocal = (p) => path.resolve(p).toLowerCase().startsWith(path.resolve(USER_DATA).toLowerCase() + path.sep);

async function snapshotDatabase(src, dest) {
  // VACUUM INTO writes a consistent single-file copy even while the app has the database open.
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const db = new DatabaseSync(src, { readOnly: true });
    try {
      db.exec('PRAGMA busy_timeout = 5000');
      db.prepare('VACUUM INTO ?').run(dest);
    } finally {
      db.close();
    }
    return;
  } catch (err) {
    if (err?.code !== 'ERR_UNKNOWN_BUILTIN_MODULE') throw new ExportError(`The database could not be copied: ${err.message}`);
  }
  // Node without node:sqlite: a plain file copy, which is only safe with the app closed.
  say('      Note: this Node.js has no built-in SQLite, so the file is copied as is. Close the app before exporting.');
  fs.copyFileSync(src, dest);
}

async function exportData() {
  const cfg = desktopConfig();
  const transfer = path.join(OUT, 'transfer');
  fs.mkdirSync(transfer, { recursive: true });
  const manifest = { exportedAt: new Date().toISOString(), fromComputer: process.env.COMPUTERNAME ?? '', database: null, config: {} };

  for (const key of ['databasePath', 'backupFolder', 'logFolder']) {
    if (!isLocal(cfg[key])) manifest.config[key] = cfg[key];
  }
  if (cfg.portal) manifest.config.portal = cfg.portal;

  if (manifest.config.databasePath) {
    say(`      The database is shared at ${cfg.databasePath}.`);
    say('      It is not copied: the new PC will use the same shared database.');
  } else if (!fs.existsSync(cfg.databasePath)) {
    say(`      No database found at ${cfg.databasePath}.`);
    say('      The desktop app has not been opened on this PC yet, so there is no data to copy.');
  } else {
    const dest = path.join(transfer, 'ResumeFilterDB.sqlite');
    await snapshotDatabase(cfg.databasePath, dest);
    manifest.database = 'ResumeFilterDB.sqlite';
    say(`      Database copied (${mb(fs.statSync(dest).size)}) from ${cfg.databasePath}`);
  }
  for (const [k, v] of Object.entries(manifest.config)) say(`      Setting kept: ${k} = ${JSON.stringify(v)}`);
  fs.writeFileSync(path.join(transfer, 'manifest.json'), JSON.stringify(manifest, null, 2));
}

function writeInstructions() {
  const text = [
    'Resume Filter System - moving to a new PC',
    '==========================================',
    '',
    '1. Copy this whole "Resume Filter System" folder to the new PC, for example to',
    '   C:\\Resume Filter System  (or unzip the .zip there). Avoid a OneDrive-synced folder.',
    '2. Double-click start.bat. The first run needs internet: it installs Node.js if missing,',
    '   installs the dependencies and builds the app (a few minutes).',
    NO_DATA
      ? '3. The app starts with an empty database. Sign in with admin / admin123 and choose a new password.'
      : '3. Before the app opens, start.bat imports the data in the "transfer" folder (applicants,\n' +
        '   vacancies, user accounts, portal accounts and settings). Sign in with the same usernames\n' +
        '   and passwords as on the old PC. The folder is then renamed "transfer-imported".',
    '',
    'If the new PC already has a Resume Filter database, it is NOT overwritten. The copied',
    'database is placed in its backups instead: sign in as an Administrator and restore it from',
    'Administration > Backup and restore.',
    '',
    'Backups and logs from the old PC are not copied. They stay in',
    '%APPDATA%\\Resume Filter System on the old PC.',
    '',
  ].join('\r\n');
  fs.writeFileSync(path.join(OUT, 'MOVING-TO-A-NEW-PC.txt'), text);
}

function zip() {
  const file = path.join(OUT_DIR, `${NAME} ${new Date().toISOString().slice(0, 10)}.zip`);
  fs.rmSync(file, { force: true });
  // tar.exe ships with Windows 10 1803+; -a picks the format from the .zip extension. The full path
  // avoids a GNU tar earlier on PATH (Git), which cannot write zips.
  const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
  const r = spawnSync(tar, ['-a', '-c', '-f', file, NAME], { cwd: OUT_DIR, stdio: ['ignore', 'ignore', 'pipe'] });
  if (r.error || r.status !== 0) {
    say(`      Could not create the .zip (${r.error?.message ?? r.stderr.toString().trim()}). Copy the folder instead.`);
    return;
  }
  say(`      ${file} (${mb(fs.statSync(file).size)})`);
}

async function main() {
  say('==================================================');
  say(' Resume Filter System - export for a new PC');
  say('==================================================');

  say('\n[1/4] Preparing the export folder');
  try {
    fs.rmSync(OUT, { recursive: true, force: true });
  } catch (err) {
    throw new ExportError(`The previous export could not be removed (${err.message}). Close any window or program using ${OUT} and try again.`);
  }
  fs.mkdirSync(OUT, { recursive: true });
  say(`      ${OUT}`);

  say('\n[2/4] Copying the application');
  copySource();

  say('\n[3/4] Copying the data');
  if (NO_DATA) say('      Skipped (--no-data): the new PC starts with an empty database.');
  else await exportData();
  writeInstructions();

  say('\n[4/4] Creating the .zip');
  if (NO_ZIP) say('      Skipped (--no-zip).');
  else zip();

  say('\nDone. Copy the folder (or the .zip) to the new PC and run start.bat there.');
  say('Instructions: MOVING-TO-A-NEW-PC.txt inside the folder.');
  if (!NO_DATA) say('The export contains applicant personal data: keep the copy secure and delete it once moved.');
}

main().then(() => process.exit(0), (err) => {
  say('\nERROR');
  say(err.message);
  if (!(err instanceof ExportError) && err.stack) console.error(err.stack);
  process.exit(1);
});
