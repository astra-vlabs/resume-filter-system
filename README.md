# Resume Filter System

Screens, scores and shortlists job applicants for the Simbisa Brands HR Department.
The blueprint in [`docs/system-blueprint.md`](docs/system-blueprint.md) is the specification. This implementation is an **Electron desktop app** built with Node.js, TypeScript and React (TSX) in place of the blueprint's VB.NET/WinForms, with SQLite (`node:sqlite`, built into Node) in place of Access. The same server can also run standalone for browser access.

Applicants apply on their own through the **applicant self-service portal**, a website the desktop app hosts while it is open. HR keeps full control from the desktop app. See [Applicant portal](#applicant-portal).

## Requirements

- Node.js 22.12 or later (developed on Node 24); `start.bat` installs it if missing
- Windows 10+, macOS or Linux

## One-click start (Windows)

Double-click **`start.bat`**.

- **First run:** installs Node.js if it is missing (via `winget`), installs the dependencies, downloads the Electron runtime, builds the app and opens it. This takes a few minutes and needs an internet connection. The app creates its database, backup folder and `config.json` itself on first launch (see below).
- **Later runs:** skips straight to opening the app (well under a second of checks). It reinstalls only if `package-lock.json` changes, and rebuilds only if the source changes.
- **Portal in the browser:** once the app is open, it also opens the [applicant portal](#applicant-portal) in your default web browser.
- **Errors:** if something fails, the window stays open with what went wrong and what to do. A log is kept in `.launcher\launcher.log`.

| Command | Purpose |
|---|---|
| `start.bat --setup` | Redo the whole setup (repair a broken install) |
| `start.bat --no-launch` | Set up or rebuild without opening the app |
| `start.bat --no-browser` | Open the app, but not the applicant portal in the browser |

From a Command Prompt, type `.\start.bat`: plain `start.bat` is read by cmd as its built-in `start` command.

## Moving to a new PC

1. **On the old PC,** double-click **`export.bat`**. It writes `export\Resume Filter System\` and a dated `.zip` of it containing:
   - **the application:** without anything `start.bat` rebuilds, so it is under 1 MB;
   - **a `transfer` folder:** a snapshot of the desktop app's database (applicants, vacancies, user and portal accounts) and its portal settings. The snapshot is consistent even with the app open.
2. **Copy** the folder or the `.zip` to the new PC, for example to `C:\Resume Filter System`.
3. **On the new PC,** double-click `start.bat`. The first run sets up as usual (it needs the internet) and imports the `transfer` folder before the app opens. Everyone signs in with the same usernames and passwords as before. The folder is then renamed `transfer-imported`, so it is never imported twice.

| Command | Purpose |
|---|---|
| `export.bat --no-data` | Application only: the new PC starts with an empty database (`admin` / `admin123`) |
| `export.bat --no-zip` | Folder only, no `.zip` |

**Details**

- **Existing database:** if the new PC already has a database, it is not overwritten. The copied data is saved in its backups instead, to restore from *Administration → Backup and restore*.
- **Shared network database:** if `config.json` points at one, the database is not copied. The new PC is set to use the same shared database.
- **Not copied:** backups and logs stay on the old PC.
- **Personal data:** the export holds applicants' personal data. Keep the copy secure and delete it once the move is done.

## Signing in

| | |
|---|---|
| **Username** | `admin` |
| **Password** | `admin123` |
| **Role** | Administrator |

- **First sign-in:** this default account is created automatically when the database is new. You must choose a new password the first time you sign in, and `admin123` stops working after that.
- **Other users:** the Administrator then creates the Officer and Manager accounts under *Administration → User accounts*.
- **Lockout:** three wrong passwords lock an account until an Administrator resets it. Keep at least two Administrator accounts. The default `admin` account is only created when the database has no users at all, so a locked-out sole Administrator cannot be recovered without restoring a backup or starting a new database.
- **This development copy:** the repository's own `data\ResumeFilterDB.sqlite` was used for testing, and its admin password has already been changed to `StrongPass1`. The desktop app keeps a separate database in `%APPDATA%`, which starts with `admin123`.

## Applicant portal

Applicants don't need HR to type in their CV. On the portal they:

- **Browse open jobs:** they see each job's requirements (minimum qualification, years, required and advantageous skills). The scoring weights stay internal.
- **Create an account:** with their email and a password.
- **Build their profile:** personal details, qualifications, work experience and skills, in the same grids and with the same validation HR uses.
- **Check before applying:** a job page charts their profile against each minimum requirement (qualification, years, required skills) with a pass or fail per item. Scores and ranks are never shown to applicants.
- **See their own numbers:** the profile shows total experience, highest qualification and years per job; *My applications* charts where their applications stand.
- **Apply:** one click per job. They can withdraw and apply again while the job is open.
- **Follow their applications:** each shows its status, which HR sets: Submitted, Shortlisted, Unsuccessful or Withdrawn.
- **Manage their account:** change email or password, or delete the account with everything in it.

**Where it runs.** The desktop app serves the portal on port **8090** while it is open. The addresses to share are under *Applicants → Portal accounts*, and `start.bat` prints them too. On first use, Windows Firewall asks whether to allow the app: allow private networks so other computers can reach it. To reach applicants on the internet, put the portal behind your company's web server or reverse proxy. The portal port serves **only** the portal: staff endpoints are not mounted there at all.

To keep the portal up when no HR computer is on, run it on its own on an always-on machine, pointing at the same shared database:

```bat
npm run build
set RFS_DB=\\hr-server\ResumeFilterDB\ResumeFilterDB.sqlite
npm run portal
```

That process serves only the portal (no staff API) and takes no backups; the desktop app keeps doing those.

**HR's side.**

- **Portal applicants are ordinary applicants:** search, edit, screen and report on them as usual. A *Portal* tag marks them in the applicant list.
- **Linked screening includes them:** applying links them to the vacancy, so "only linked applicants" screening picks them up.
- **On the applicant's page,** an *Applicant portal* card shows their sign-in and applications. HR can set each application's status, add an application on their behalf, give a temporary password, disable or unlock the account, or remove the sign-in.
- **Applicants → Portal accounts** lists every account. It is also where HR links a new account to a record HR captured earlier from a paper CV, after checking the person's ID.
- **Forgotten passwords:** the portal sends no email, so applicants who forget their password ask HR for a temporary one, which they must change when they sign in.
- **Lockout:** five wrong passwords lock a portal account for 15 minutes, or until HR unlocks it. Sign-in and registration are also limited per network address.
- **Deleting:** deleting an applicant in HR also deletes their portal sign-in and applications.

**Turning it off.** Set `"portal": { "enabled": false }` in `config.json`, or set `PORTAL=off` for the standalone server.

## Getting started (development)

```bash
npm install
npm run seed       # loads the blueprint §8 reference case (Shift Supervisor + applicants A1–A6)
npm run dev        # API on :3001, UI on http://localhost:5173 (hot reload)
```

In development the portal is at http://localhost:5173/portal/.

Sign in as described in [Signing in](#signing-in).

### Desktop app (Electron)

```bash
npm run electron   # build and launch the desktop app
npm run dist       # Windows installer → release/Resume Filter System Setup <version>.exe
npm run dist:dir   # unpacked app only → release/win-unpacked/ (faster, for testing)
```

The installer is per-user, lets the user choose the install folder, and adds desktop and Start-menu shortcuts. It is **not code-signed**, so Windows SmartScreen will warn on first run until a signing certificate is configured.

The desktop app keeps its data in `%APPDATA%\Resume Filter System\` (`data\`, `backups\`, `logs\`). On first launch it writes a `config.json` there, which you can edit to point at a **shared network database** (blueprint §9.3):

```json
{
  "databasePath": "\\\\hr-server\\ResumeFilterDB\\ResumeFilterDB.sqlite",
  "backupFolder": "\\\\hr-server\\ResumeFilterDB\\backups",
  "logFolder": "C:\\Users\\you\\AppData\\Roaming\\Resume Filter System\\logs",
  "portal": { "enabled": true, "port": 8090, "host": "0.0.0.0" }
}
```

Help → *Open data folder* in the (Alt-revealed) native menu opens that folder, and Help → *Open applicant portal* opens the portal in your browser.

### Standalone server (browser access)

For a production-style browser run, build the UI and let the API serve it:

```bash
npm run build
npm start          # HR app on http://localhost:3001, applicant portal on port 8090
npm run portal     # applicant portal only (no staff API)
```

| Command | Purpose |
|---|---|
| `npm test` | Vitest: scoring engine unit tests, API integration tests (T01–T21 except UI-only items) and applicant portal tests |
| `npx vitest run tests/scoringEngine.test.ts -t "reference case"` | Run a single test file / test name |
| `npm run typecheck` | `tsc` over client and server |
| `npm run seed -- --demo` | Also adds 500 generated applicants (performance check, T20) |

## Configuration (environment variables)

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3001` | API / app port |
| `RFS_DB` | `data/ResumeFilterDB.sqlite` | Database file (put it in a restricted shared folder for multi-workstation use) |
| `RFS_BACKUP_DIR` | `backups/` | Backup folder (daily copies kept 14, weekly kept 8) |
| `RFS_LOG_DIR` | `logs/` | Error log location |
| `HOST` | `127.0.0.1` | Standalone server bind address (set `0.0.0.0` to serve other workstations) |
| `PORTAL` | `on` | `off` stops the standalone server starting the applicant portal |
| `PORTAL_PORT` | `8090` | Applicant portal port |
| `PORTAL_HOST` | `0.0.0.0` | Applicant portal bind address (`0.0.0.0` = reachable from other computers) |

In the desktop app the same `RFS_*` variables override `config.json`.

## Layout

```
electron/main.ts           Desktop shell: starts the server in-process on a private port, opens the window
scripts/build-electron.mjs esbuild bundle of main + server → dist/electron/main.cjs
shared/types.ts            Types and constants used by both sides (roles, qualification ranks 1–7)
server/db/                 Data access layer: the ONLY code that touches the database
server/logic/              Business logic: scoringEngine, validation, authentication, services, reportGenerator, backups
server/routes/api.ts       Staff HTTP endpoints with role checks
server/routes/portal.ts    Applicant portal endpoints (the only API on the portal port)
client/src/                HR React UI (views/, components/), hash-routed
client/portal/             Applicant portal React UI (shares components and styles with client/src)
tests/                     Vitest suites
docs/system-blueprint.md   System blueprint (the specification)
release/                   Windows installer built by npm run dist
```
