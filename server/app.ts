// Builds the Express app. Routes call business-logic services only; none touches the database directly.

import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Database } from './db/Database';
import { Authentication } from './logic/authentication';
import { ApplicantService } from './logic/applicantService';
import { VacancyService } from './logic/vacancyService';
import { UserService } from './logic/userService';
import { BackupService } from './logic/backupService';
import { ApplicationService } from './logic/applicationService';
import { PortalService } from './logic/portalService';
import { DashboardService } from './logic/dashboardService';
import { AppError, logError } from './logic/errors';
import { apiRouter } from './routes/api';
import { portalRouter } from './routes/portal';
import type { PortalInfo, SessionUser } from '../shared/types';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { user?: SessionUser; token?: string }
  }
}

export interface AppContext {
  db: Database;
  auth: Authentication;
  applicants: ApplicantService;
  vacancies: VacancyService;
  users: UserService;
  backups: BackupService;
  applications: ApplicationService;
  portal: PortalService;
  dashboard: DashboardService;
  /** Where applicants can reach the portal; shown to HR so they can share the address. */
  portalInfo: PortalInfo;
  options: ContextOptions;
}

export interface ContextOptions {
  /** Sign-in and registration attempts allowed per address per 10 minutes on the portal. */
  portalAttemptLimit: number;
}

export function createContext(dbFile: string, backupDir: string, options: Partial<ContextOptions> = {}): AppContext {
  const db = new Database(dbFile);
  const auth = new Authentication(db);
  auth.ensureDefaultAdmin();
  const applicants = new ApplicantService(db);
  const vacancies = new VacancyService(db);
  return {
    db,
    auth,
    applicants,
    vacancies,
    users: new UserService(db),
    backups: new BackupService(db, backupDir),
    applications: new ApplicationService(db),
    portal: new PortalService(db, applicants, vacancies),
    dashboard: new DashboardService(db, vacancies),
    portalInfo: { enabled: false, urls: [] },
    options: { portalAttemptLimit: 20, ...options },
  };
}

function baseApp() {
  const app = express();
  app.disable('x-powered-by');
  // Client addresses come from the socket, or from X-Forwarded-For only when a proxy on this machine sets it.
  app.set('trust proxy', 'loopback');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  return app;
}

/** The staff application (desktop app, or the standalone server). It also serves the portal at /portal
 *  so HR can preview it and so `npm run dev` needs one server. */
export function createApp(ctx: AppContext, clientDir?: string) {
  const app = baseApp();
  app.use('/api/portal', portalRouter(ctx));
  app.use('/api', apiRouter(ctx));

  if (clientDir && fs.existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.get(/^\/portal(\/.*)?$/, (_req, res) => res.sendFile(path.join(clientDir, 'portal', 'index.html')));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(clientDir, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}

/** The public applicant portal: the portal API and pages only. Staff endpoints are not mounted at all. */
export function createPortalApp(ctx: AppContext, clientDir?: string) {
  const app = baseApp();
  app.use('/api/portal', portalRouter(ctx));
  app.use('/api', (_req, _res, next) => next(new AppError('Not found.', 404)));

  if (clientDir && fs.existsSync(clientDir)) {
    app.use('/assets', express.static(path.join(clientDir, 'assets'), { fallthrough: false }));
    app.get(/.*/, (_req, res) => res.sendFile(path.join(clientDir, 'portal', 'index.html')));
  }

  app.use(errorHandler);
  return app;
}

// The program never closes on error: users get a plain-language message, details go to the log.
function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({ message: err.message, fieldErrors: err.fieldErrors });
    return;
  }
  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({ message: 'The request could not be read.' });
    return;
  }
  const status = (err as { status?: unknown })?.status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    // e.g. a missing static file or an oversized body: the request's fault, not worth logging.
    res.status(status).json({ message: status === 404 ? 'Not found.' : 'The request could not be processed.' });
    return;
  }
  logError(`${req.method} ${req.path}`, req.user?.username ?? (req.account ? `applicant ${req.account.email}` : undefined), err);
  res.status(500).json({ message: 'Something went wrong while doing that. The details have been written to the error log.' });
}
