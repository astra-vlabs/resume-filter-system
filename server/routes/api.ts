import { Router, type NextFunction, type Request, type Response } from 'express';
import type { AppContext } from '../app';
import type { ApplicationStatus, Role, VacancyStatus } from '../../shared/types';
import { AppError, readErrorLog } from '../logic/errors';
import { screen, WeightsError } from '../logic/scoringEngine';
import { applicantListCsv, csvFileName, shortlistCsv } from '../logic/reportGenerator';

const ALL: Role[] = ['Administrator', 'Officer', 'Manager'];
const STAFF: Role[] = ['Administrator', 'Officer'];
const ADMIN: Role[] = ['Administrator'];

const idParam = (req: Request) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Not found.', 404);
  return id;
};

const sendCsv = (res: Response, name: string, body: string) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${csvFileName(name)}"`);
  res.send(body);
};

export function apiRouter(ctx: AppContext): Router {
  const r = Router();

  const authenticate = (req: Request, _res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    const user = ctx.auth.resolve(token);
    if (!user) return next(new AppError('Your session has ended. Please log in again.', 401));
    req.user = user;
    req.token = token;
    next();
  };

  /** Role gate; also blocks everything except changing the password until a temporary password is replaced. */
  const allow = (roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
    if (req.user!.mustChangePassword) return next(new AppError('You must change your password before continuing.', 403));
    if (!roles.includes(req.user!.role)) return next(new AppError('Your role does not allow this action.', 403));
    next();
  };

  // ── Authentication ────────────────────────────────────────────────
  r.post('/auth/login', (req, res) => {
    res.json(ctx.auth.login(req.body?.username, req.body?.password));
  });
  r.post('/auth/logout', authenticate, (req, res) => {
    ctx.auth.logout(req.token!);
    res.json({ ok: true });
  });
  r.get('/auth/me', authenticate, (req, res) => res.json(req.user));
  r.post('/auth/change-password', authenticate, (req, res) => {
    ctx.auth.changePassword(req.user!.userId, req.body?.currentPassword, req.body?.newPassword);
    res.json(ctx.auth.resolve(req.token));
  });

  r.use(authenticate);

  // ── Vacancies ─────────────────────────────────────────────────────
  r.get('/vacancies', allow(ALL), (req, res) => {
    const status = req.query.status as VacancyStatus | undefined;
    res.json(ctx.vacancies.list(status === 'Open' || status === 'Closed' ? status : undefined));
  });
  r.get('/vacancies/:id', allow(ALL), (req, res) => res.json(ctx.vacancies.get(idParam(req))));
  r.post('/vacancies', allow(STAFF), (req, res) => res.status(201).json(ctx.vacancies.save(req.body)));
  r.put('/vacancies/:id', allow(STAFF), (req, res) => res.json(ctx.vacancies.save(req.body, idParam(req))));
  r.post('/vacancies/:id/status', allow(STAFF), (req, res) => {
    const status = req.body?.status;
    if (status !== 'Open' && status !== 'Closed') throw new AppError('Status must be Open or Closed.');
    res.json(ctx.vacancies.setStatus(idParam(req), status));
  });

  // ── Applicants ────────────────────────────────────────────────────
  r.get('/applicants', allow(STAFF), (req, res) => {
    res.json(ctx.applicants.list({ search: req.query.search as string, vacancyId: Number(req.query.vacancyId) || undefined }));
  });
  r.get('/applicants/:id', allow(STAFF), (req, res) => res.json(ctx.applicants.get(idParam(req))));
  r.post('/applicants', allow(STAFF), (req, res) => res.status(201).json(ctx.applicants.save(req.body)));
  r.put('/applicants/:id', allow(STAFF), (req, res) => res.json(ctx.applicants.save(req.body, idParam(req))));
  r.delete('/applicants/:id', allow(STAFF), (req, res) => {
    ctx.applicants.delete(idParam(req));
    res.json({ ok: true });
  });

  // ── Applications and portal accounts (HR side of the applicant portal) ──
  r.get('/applicants/:id/portal', allow(STAFF), (req, res) => {
    const id = idParam(req);
    ctx.applicants.get(id);
    res.json({ account: ctx.portal.accountForApplicant(id), applications: ctx.applications.forApplicant(id) });
  });
  r.post('/applicants/:id/applications', allow(STAFF), (req, res) => {
    res.status(201).json(ctx.applications.apply(idParam(req), Number(req.body?.vacancyId)));
  });
  r.post('/applications/:id/status', allow(STAFF), (req, res) => {
    res.json(ctx.applications.setStatus(idParam(req), req.body?.status as ApplicationStatus));
  });
  r.delete('/applications/:id', allow(STAFF), (req, res) => {
    ctx.applications.delete(idParam(req));
    res.json({ ok: true });
  });

  r.get('/dashboard', allow(ALL), (_req, res) => res.json(ctx.dashboard.stats()));
  r.get('/portal-info', allow(ALL), (_req, res) => res.json(ctx.portalInfo));
  r.get('/portal-accounts', allow(STAFF), (_req, res) => res.json(ctx.portal.listAccounts()));
  r.post('/portal-accounts/:id/active', allow(STAFF), (req, res) => {
    ctx.portal.setActive(idParam(req), !!req.body?.isActive);
    res.json({ ok: true });
  });
  r.post('/portal-accounts/:id/unlock', allow(STAFF), (req, res) => {
    ctx.portal.unlock(idParam(req));
    res.json({ ok: true });
  });
  r.post('/portal-accounts/:id/reset-password', allow(STAFF), (req, res) => {
    ctx.portal.resetPassword(idParam(req), String(req.body?.password ?? ''));
    res.json({ ok: true });
  });
  r.post('/portal-accounts/:id/link', allow(STAFF), (req, res) => {
    ctx.portal.linkToApplicant(idParam(req), Number(req.body?.applicantId));
    res.json({ ok: true });
  });
  r.post('/portal-accounts/:id/unlink', allow(STAFF), (req, res) => {
    ctx.portal.unlink(idParam(req));
    res.json({ ok: true });
  });
  r.delete('/portal-accounts/:id', allow(STAFF), (req, res) => {
    ctx.portal.deleteLogin(idParam(req));
    res.json({ ok: true });
  });

  // ── Filter and Score ──────────────────────────────────────────────
  // Scores are never stored: every screening and every report recalculates from the current criteria.
  const runScreening = (vacancyId: number, onlyLinked: boolean) => {
    const vacancy = ctx.vacancies.get(vacancyId);
    try {
      return screen(vacancy, ctx.applicants.loadProfiles(onlyLinked ? vacancyId : undefined));
    } catch (err) {
      if (err instanceof WeightsError) throw new AppError(err.message);
      throw err;
    }
  };

  r.post('/screening/:id', allow(STAFF), (req, res) => {
    const vacancy = ctx.vacancies.get(idParam(req));
    if (vacancy.status !== 'Open') throw new AppError('Only open vacancies can be screened. Reopen the vacancy first.');
    res.json(runScreening(vacancy.vacancyId!, !!req.body?.onlyLinked));
  });

  // ── Reports ───────────────────────────────────────────────────────
  r.get('/reports/shortlist/:id', allow(ALL), (req, res) => {
    const result = runScreening(idParam(req), req.query.onlyLinked === 'true');
    if (req.query.format === 'csv') return sendCsv(res, `shortlist-${result.vacancy.jobTitle}`, shortlistCsv(result, req.user!.fullName));
    res.json({ ...result, preparedBy: req.user!.fullName });
  });
  r.get('/reports/applicants', allow(ALL), (req, res) => {
    const list = ctx.applicants.list({
      vacancyId: Number(req.query.vacancyId) || undefined,
      from: (req.query.from as string) || undefined,
      to: (req.query.to as string) || undefined,
    });
    if (req.query.format === 'csv') return sendCsv(res, 'applicant-list', applicantListCsv(list));
    res.json(list);
  });

  // ── Administration ────────────────────────────────────────────────
  r.get('/users', allow(ADMIN), (_req, res) => res.json(ctx.users.list()));
  r.post('/users', allow(ADMIN), (req, res) => res.status(201).json(ctx.users.create(req.body)));
  r.put('/users/:id', allow(ADMIN), (req, res) => res.json(ctx.users.update(idParam(req), req.body, req.user!.userId)));
  r.post('/users/:id/reset-password', allow(ADMIN), (req, res) => res.json(ctx.users.resetPassword(idParam(req), req.body?.password)));

  r.get('/backups', allow(ADMIN), (_req, res) => res.json(ctx.backups.list()));
  r.post('/backups', allow(ADMIN), (_req, res) => res.status(201).json(ctx.backups.create('manual')));
  r.post('/backups/restore', allow(ADMIN), (req, res) => {
    const restored = ctx.backups.restore(String(req.body?.name ?? ''));
    // User rows may differ in the restored copy, so everyone else signs in again.
    ctx.auth.clearSessions(req.token);
    ctx.portal.clearSessions();
    res.json({ restored, me: ctx.auth.resolve(req.token) ?? null });
  });

  r.get('/error-log', allow(ADMIN), (_req, res) => res.json(readErrorLog()));

  r.use((_req, _res, next) => next(new AppError('Not found.', 404)));
  return r;
}
