// Applicant portal endpoints (/api/portal/*). This is the only API the public-facing portal server
// mounts; staff endpoints are never reachable from it. Routes call PortalService and ApplicationService only.

import { Router, type NextFunction, type Request, type Response } from 'express';
import type { AppContext } from '../app';
import type { PortalAccount } from '../../shared/types';
import { AppError } from '../logic/errors';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { account?: PortalAccount; portalToken?: string }
  }
}

const idParam = (req: Request) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Not found.', 404);
  return id;
};

/** Per-address limit on sign-in and registration attempts, against password guessing and sign-up spam. */
export function attemptLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = req.ip ?? 'unknown';
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) return next(new AppError('Too many attempts from this connection. Wait a few minutes and try again.', 429));
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 10_000) hits.clear(); // bound memory under a flood
    next();
  };
}

export function portalRouter(ctx: AppContext): Router {
  const r = Router();
  const limit = attemptLimiter(ctx.options.portalAttemptLimit, 10 * 60_000);

  const authenticate = (req: Request, _res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    const account = ctx.portal.resolve(token);
    if (!account) return next(new AppError('Your session has ended. Please sign in again.', 401));
    req.account = account;
    req.portalToken = token;
    next();
  };
  /** A temporary password from HR must be replaced before anything else. */
  const ready = (req: Request, _res: Response, next: NextFunction) => {
    if (req.account!.mustChangePassword) return next(new AppError('Choose a new password before continuing.', 403));
    next();
  };

  // ── Public ────────────────────────────────────────────────────────
  r.get('/vacancies', (_req, res) => res.json(ctx.portal.openVacancies()));
  r.get('/vacancies/:id', (req, res) => res.json(ctx.portal.vacancy(idParam(req))));
  r.post('/register', limit, (req, res) => res.status(201).json(ctx.portal.register(req.body?.email, req.body?.password)));
  r.post('/login', limit, (req, res) => res.json(ctx.portal.login(req.body?.email, req.body?.password)));

  // ── Signed in ─────────────────────────────────────────────────────
  r.use(authenticate);
  r.get('/me', (req, res) => res.json(req.account));
  r.post('/logout', (req, res) => {
    ctx.portal.logout(req.portalToken!);
    res.json({ ok: true });
  });
  r.post('/account/password', (req, res) => {
    res.json(ctx.portal.changePassword(req.account!.accountId, req.body?.currentPassword, req.body?.newPassword));
  });

  r.use(ready);
  r.post('/account/email', (req, res) => res.json(ctx.portal.changeEmail(req.account!.accountId, req.body?.password, req.body?.email)));
  r.post('/account/delete', (req, res) => {
    ctx.portal.deleteOwnAccount(req.account!.accountId, req.body?.password);
    res.json({ ok: true });
  });

  r.get('/profile', (req, res) => res.json(ctx.portal.getProfile(req.account!.accountId)));
  r.put('/profile', (req, res) => res.json(ctx.portal.saveProfile(req.account!.accountId, req.body)));
  r.get('/profile/summary', (req, res) => res.json(ctx.portal.profileSummary(req.account!.accountId)));

  r.get('/vacancies/:id/check', (req, res) => res.json(ctx.portal.checkRequirements(req.account!.accountId, idParam(req))));

  r.get('/applications', (req, res) => {
    const account = req.account!;
    res.json(account.hasProfile ? ctx.applications.forApplicant(ctx.portal.requireApplicantId(account.accountId)) : []);
  });
  r.post('/applications', (req, res) => {
    const applicantId = ctx.portal.requireApplicantId(req.account!.accountId);
    const vacancyId = Number(req.body?.vacancyId);
    if (!Number.isInteger(vacancyId) || vacancyId <= 0) throw new AppError('Choose a vacancy to apply for.');
    res.status(201).json(ctx.applications.apply(applicantId, vacancyId));
  });
  r.post('/applications/:id/withdraw', (req, res) => {
    res.json(ctx.applications.withdraw(ctx.portal.requireApplicantId(req.account!.accountId), idParam(req)));
  });

  r.use((_req, _res, next) => next(new AppError('Not found.', 404)));
  return r;
}
