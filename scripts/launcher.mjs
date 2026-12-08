// One-click launcher, run by start.bat. Uses only Node built-ins, so it works before `npm install`.
//
// Each run it checks three things and only redoes the ones that are out of date:
//   1. dependencies  - node_modules matches package-lock.json and the Electron binary is present
//   2. build         - dist/ was built from the current source
//   3. launch        - starts the desktop app and confirms it stayed up
// What was done is remembered in .launcher/state.json. `start.bat --setup` forces a full redo.
//
// The database, backup folder and config.json are created by the app itself on first launch
// (electron/main.ts), in %APPDATA%\Resume Filter System\.

import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATE_DIR = path.join(ROOT, '.launcher');
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const LOG_FILE = path.join(STATE_DIR, 'launcher.log');
const MIN_NODE = [22, 12]; // Vite 8 needs 22.12+

const args = new Set(process.argv.slice(2).map((a) => a.toLowerCase()));
const FORCE = args.has('--setup') || args.has('--repair');
const NO_LAUNCH = args.has('--no-launch');
const NO_BROWSER = args.has('--no-browser');

class LaunchError extends Error {
  constructor(message, hint) { super(message); this.hint = hint; }
}

// ---------- output ----------

fs.mkdirSync(STATE_DIR, { recursive: true });
const log = (line) => { try { fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${line}\n`); } catch { /* never fatal */ } };
const say = (line = '') => { console.log(line); log(line); };
const step = (n, total, text) => say(`\n[${n}/${total}] ${text}`);

// ---------- state ----------

function readState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; }
}
function writeState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

const sha = (data) => crypto.createHash('sha256').update(data).digest('hex').slice(0, 16);

/** Fingerprint of every input to the build: path, size and mtime of each file. */
function sourceFingerprint() {
  const inputs = ['client', 'server', 'shared', 'electron', 'build',
    'scripts/build-electron.mjs', 'vite.config.ts', 'package.json', 'package-lock.json', 'tsconfig.json'];
  const parts = [];
  const walk = (p) => {
    let st;
    try { st = fs.statSync(p); } catch { return; }
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(p).sort()) if (name !== 'node_modules') walk(path.join(p, name));
    } else {
      parts.push(`${path.relative(ROOT, p)}|${st.size}|${st.mtimeMs}`);
    }
  };
  for (const i of inputs) walk(path.join(ROOT, i));
  return sha(parts.join('\n'));
}

function lockFingerprint() {
  const lock = path.join(ROOT, 'package-lock.json');
  return fs.existsSync(lock) ? sha(fs.readFileSync(lock)) : 'no-lock';
}

// ---------- commands ----------

const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(title, cmd, cmdArgs, hint) {
  say(`      > ${cmd} ${cmdArgs.join(' ')}`);
  // npm.cmd can only be started through the shell on Windows, so it goes as one command line
  // (its arguments are fixed strings here). node.exe is started directly so a space in its path
  // (C:\Program Files) is not split by the shell.
  const r = process.platform === 'win32' && cmd === NPM
    ? spawnSync(`${cmd} ${cmdArgs.join(' ')}`, { cwd: ROOT, stdio: 'inherit', shell: true })
    : spawnSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit' });
  if (r.error) throw new LaunchError(`${title} could not start: ${r.error.message}`, hint);
  if (r.status !== 0) throw new LaunchError(`${title} failed (exit code ${r.status}).`, hint);
}

const NETWORK_HINT =
  'Check the internet connection (the first setup downloads about 300 MB), then run start.bat again.\n' +
  'Behind a company proxy, set it once with:  npm config set proxy http://proxy:port  and  npm config set https-proxy http://proxy:port';

// ---------- steps ----------

function checkNode() {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < MIN_NODE[0] || (major === MIN_NODE[0] && minor < MIN_NODE[1])) {
    throw new LaunchError(
      `Node.js ${process.versions.node} is too old. Version ${MIN_NODE.join('.')} or later is required.`,
      'Install the current LTS from https://nodejs.org (or: winget install OpenJS.NodeJS.LTS), then run start.bat again.');
  }
  const free = fs.statfsSync?.(ROOT);
  if (free && free.bavail * free.bsize < 1024 ** 3) {
    say('      Warning: less than 1 GB free on this drive. Setup may fail.');
  }
  say(`      Node.js ${process.versions.node} OK`);
}

function electronBinary() {
  try {
    const rel = fs.readFileSync(path.join(ROOT, 'node_modules', 'electron', 'path.txt'), 'utf8').trim();
    const exe = path.join(ROOT, 'node_modules', 'electron', 'dist', rel);
    return fs.existsSync(exe) ? exe : undefined;
  } catch { return undefined; }
}

function ensureDependencies(state) {
  const lock = lockFingerprint();
  const installed = fs.existsSync(path.join(ROOT, 'node_modules', '.package-lock.json'));
  if (!FORCE && installed && state.lock === lock && electronBinary()) {
    say('      Already installed, skipping.');
    return false;
  }
  say(installed ? '      package-lock.json changed or install incomplete; reinstalling.' : '      First run: installing dependencies. This takes a few minutes.');
  try {
    run('npm ci', NPM, ['ci', '--no-audit', '--no-fund'], NETWORK_HINT);
  } catch (err) {
    // ci refuses when the lock file and package.json disagree; a normal install repairs that.
    say(`      ${err.message} Retrying with npm install.`);
    run('npm install', NPM, ['install', '--no-audit', '--no-fund'], NETWORK_HINT);
  }
  if (!electronBinary()) {
    // Electron 44 no longer downloads its runtime during npm install, so fetch it now rather than
    // on the first launch.
    say('      Downloading the Electron runtime.');
    run('Electron download', process.execPath, [path.join('node_modules', 'electron', 'install.js')], NETWORK_HINT);
    if (!electronBinary()) {
      throw new LaunchError('The Electron runtime is still missing after installing.',
        'Antivirus software may have quarantined node_modules\\electron\\dist\\electron.exe. Allow it, then run: start.bat --setup');
    }
  }
  state.lock = lockFingerprint();
  delete state.build; // new dependencies, so rebuild
  writeState(state);
  return true;
}

function ensureBuild(state) {
  const fp = sourceFingerprint();
  const built = fs.existsSync(path.join(ROOT, 'dist', 'client', 'index.html'))
    && fs.existsSync(path.join(ROOT, 'dist', 'electron', 'main.cjs'));
  if (!FORCE && built && state.build === fp) {
    say('      Up to date, skipping.');
    return;
  }
  say(built ? '      Source changed since the last build; rebuilding.' : '      Building the application.');
  const hint = 'The source code failed to compile. Run "npm run typecheck" for details, or restore the last working files.';
  run('Building the user interface', NPM, ['run', 'build'], hint);
  run('Building the desktop shell', process.execPath, [path.join('scripts', 'build-electron.mjs')], hint);
  state.build = fp;
  writeState(state);
}

function launch() {
  const exe = electronBinary();
  if (!exe) throw new LaunchError('The Electron runtime is missing.', 'Run: start.bat --setup');
  say(`      Starting Resume Filter System...`);

  // Detached so this console can close while the app keeps running. Its stderr goes to a file
  // so a crash during start-up can be reported here.
  const errFile = path.join(STATE_DIR, 'app-startup.log');
  const errFd = fs.openSync(errFile, 'w');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE; // set by some tools; it would stop the window from opening
  const child = spawn(exe, ['.'], { cwd: ROOT, detached: true, stdio: ['ignore', 'ignore', errFd], env, windowsHide: false });
  fs.closeSync(errFd);

  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn) => { if (!settled) { settled = true; fn(); } };
    child.once('error', (err) => done(() => reject(new LaunchError(`The app could not be started: ${err.message}`, 'Run: start.bat --setup'))));
    child.once('exit', (code) => done(() => {
      // Exit code 0 within the grace period means another copy was already open and was brought forward.
      if (code === 0) { say('      The app was already running; its window has been brought to the front.'); resolve(); return; }
      const detail = fs.existsSync(errFile) ? fs.readFileSync(errFile, 'utf8').trim().split('\n').slice(-15).join('\n') : '';
      reject(new LaunchError(`The app closed during start-up (exit code ${code}).${detail ? `\n\n${detail}` : ''}`,
        'If a message box mentioned the database, check config.json in %APPDATA%\\Resume Filter System.\n' +
        'Otherwise run: start.bat --setup'));
    }));
    // Still running after the grace period: the server is up and the window is open.
    setTimeout(() => done(() => { child.unref(); say('      Running.'); resolve(); }), 6000);
  });
}

/** Imports a transfer\ folder written by export.bat on another PC (scripts/export.mjs), once.
 *  An existing database is never overwritten: the copy goes into the backups to restore by hand. */
function importTransfer() {
  const transfer = path.join(ROOT, 'transfer');
  const manifestFile = path.join(transfer, 'manifest.json');
  if (!fs.existsSync(manifestFile)) return;
  say('\nImporting data copied from another PC (transfer folder)');
  const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
  const userData = path.join(process.env.APPDATA ?? '', 'Resume Filter System');
  const configFile = path.join(userData, 'config.json');
  fs.mkdirSync(userData, { recursive: true });

  let config = {};
  try { config = JSON.parse(fs.readFileSync(configFile, 'utf8')); } catch { /* new PC: no config yet */ }
  if (Object.keys(manifest.config ?? {}).length) {
    // Shared paths and portal settings from the old PC; the app fills in the rest on first launch.
    config = { ...config, ...manifest.config };
    fs.writeFileSync(configFile, JSON.stringify(config, null, 2));
    say(`      Settings imported: ${Object.keys(manifest.config).join(', ')}`);
  }

  if (manifest.database) {
    const src = path.join(transfer, manifest.database);
    const dbPath = config.databasePath ?? path.join(userData, 'data', 'ResumeFilterDB.sqlite');
    if (!fs.existsSync(dbPath)) {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      fs.copyFileSync(src, dbPath);
      say(`      Database imported to ${dbPath}`);
      say('      Sign in with the same usernames and passwords as on the old PC.');
    } else {
      const backups = config.backupFolder ?? path.join(userData, 'backups');
      const name = `ResumeFilterDB_manual_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.sqlite`;
      fs.mkdirSync(backups, { recursive: true });
      fs.copyFileSync(src, path.join(backups, name));
      say(`      This PC already has a database, so it was left as it is.`);
      say(`      The copied data was saved as the backup ${name}.`);
      say('      To use it instead, restore it from Administration > Backup and restore.');
    }
  }
  // Renamed so a later run (or start.bat --setup) never imports it again over newer data.
  const done = path.join(ROOT, 'transfer-imported');
  fs.rmSync(done, { recursive: true, force: true });
  fs.renameSync(transfer, done);
}

/** The applicant portal address, from the desktop app's config.json (it hosts the portal while open). */
function portalAddresses() {
  let portal = { enabled: true, port: 8090, host: '0.0.0.0' };
  try {
    const file = path.join(process.env.APPDATA ?? '', 'Resume Filter System', 'config.json');
    portal = { ...portal, ...JSON.parse(fs.readFileSync(file, 'utf8')).portal };
  } catch { /* first run: the app writes config.json with these defaults */ }
  if (!portal.enabled) return [];
  if (portal.host !== '0.0.0.0') return [`http://${portal.host}:${portal.port}`];
  const lan = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => `http://${i.address}:${portal.port}`);
  return [...lan, `http://localhost:${portal.port}`];
}

// ---------- main ----------

async function main() {
  say('==================================================');
  say(' Resume Filter System launcher');
  say('==================================================');
  log(`args: ${[...args].join(' ') || '(none)'}  cwd: ${ROOT}`);

  const state = FORCE ? {} : readState();
  const firstRun = !state.setupComplete;
  if (FORCE) say('Full setup requested.');
  else if (firstRun) say('First run detected: setting everything up.');

  const total = NO_LAUNCH ? 3 : 4;
  step(1, total, 'Checking Node.js');
  checkNode();
  step(2, total, 'Dependencies');
  ensureDependencies(state);
  step(3, total, 'Application build');
  ensureBuild(state);

  if (!state.setupComplete) {
    state.setupComplete = new Date().toISOString();
    writeState(state);
    say('\nSetup complete. Later runs will skip straight to launching.');
    say('Data, backups and config.json live in %APPDATA%\\Resume Filter System');
    say('First sign-in: admin / admin123 (you will be asked to choose a new password).');
  }

  try {
    importTransfer();
  } catch (err) {
    throw new LaunchError(`The data in the transfer folder could not be imported: ${err.message}`,
      'Make sure the app is closed and the transfer folder is complete (copy it again from the old PC), then run start.bat again.');
  }

  if (NO_LAUNCH) return;
  step(4, total, 'Launching');
  await launch();
  const urls = portalAddresses();
  if (urls.length) {
    say('\nApplicant portal (open while the app runs):');
    for (const u of urls) say(`      ${u}`);
    say('If Windows Firewall asks, allow access on private networks so other computers can reach it.');
    if (!NO_BROWSER) await openPortal(urls.at(-1));
  }
}

/** Opens the portal in the default browser once it answers. A portal that does not come up is
 *  reported but never fails the launch: the HR app is already running. */
async function openPortal(url) {
  const deadline = Date.now() + 20_000;
  let up = false;
  while (!up && Date.now() < deadline) {
    try { up = (await fetch(`${url}/api/portal/vacancies`, { signal: AbortSignal.timeout(2000) })).ok; } catch { /* not listening yet */ }
    if (!up) await new Promise((r) => setTimeout(r, 500));
  }
  if (!up) {
    say(`      The portal did not answer at ${url}, so it was not opened. The app shows why (for example, its port is in use).`);
    return;
  }
  const [cmd, cmdArgs] = process.platform === 'win32'
    ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  try {
    spawn(cmd, cmdArgs, { detached: true, stdio: 'ignore' }).unref();
    say(`      Opened ${url} in your web browser.`);
  } catch (err) {
    say(`      Could not open the browser (${err.message}). Open ${url} yourself.`);
  }
}

main().then(() => process.exit(0), (err) => {
  say('\n--------------------------------------------------');
  say(' ERROR');
  say('--------------------------------------------------');
  say(err.message);
  if (err.hint) say(`\nWhat to do:\n${err.hint}`);
  if (!(err instanceof LaunchError) && err.stack) log(err.stack);
  say(`\nFull log: ${LOG_FILE}`);
  process.exit(1);
});
