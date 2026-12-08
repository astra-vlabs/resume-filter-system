// Starts the API (and the built UI, if present). Shared by the standalone server and the Electron shell.
// Optionally also starts the applicant portal on its own port, sharing the same database connection.

import os from 'node:os';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp, createContext, createPortalApp, type AppContext } from './app';
import { logError } from './logic/errors';

export interface PortalOptions {
  port: number;
  host: string; // 0.0.0.0 to accept applicants from other computers
}

export interface ServerOptions {
  dbFile: string;
  backupDir: string;
  clientDir?: string;
  port: number; // 0 picks a free port
  host?: string;
  portal?: PortalOptions;
}

export interface RunningServer {
  ctx: AppContext;
  server: Server;
  url: string;
  /** Set when the portal was requested but could not start (e.g. its port is taken). */
  portalError?: string;
  stop: () => Promise<void>;
}

/** Addresses applicants can use: every IPv4 address of this machine when listening on all interfaces. */
export function portalUrls(host: string, port: number): string[] {
  if (host !== '0.0.0.0' && host !== '::') return [`http://${host}:${port}`];
  const lan = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i!.address}:${port}`);
  return [...lan, `http://localhost:${port}`];
}

function listen(server: Server, port: number, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve((server.address() as AddressInfo).port);
    });
  });
}

const closeServer = (s: Server) => new Promise<void>((done) => { s.close(() => done()); s.closeAllConnections(); });

export async function startServer(o: ServerOptions): Promise<RunningServer> {
  const ctx = createContext(o.dbFile, o.backupDir);
  const schedule = ctx.backups.startSchedule((err) => logError('scheduledBackup', 'system', err));
  const host = o.host ?? '127.0.0.1';

  const server = createServer(createApp(ctx, o.clientDir));
  let port: number;
  try {
    port = await listen(server, o.port, host);
  } catch (err) {
    clearInterval(schedule);
    ctx.db.close();
    throw err;
  }

  // A portal that cannot start must not stop HR from working, so its failure is reported, not thrown.
  let portalServer: Server | undefined;
  let portalError: string | undefined;
  if (o.portal) {
    const ps = createServer(createPortalApp(ctx, o.clientDir));
    try {
      const portalPort = await listen(ps, o.portal.port, o.portal.host);
      portalServer = ps;
      ctx.portalInfo = { enabled: true, urls: portalUrls(o.portal.host, portalPort) };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      // Windows reports a port held by a service, or reserved by the system, as EACCES rather than EADDRINUSE.
      portalError = code === 'EADDRINUSE' || code === 'EACCES'
        ? `Port ${o.portal.port} is already in use by another program, or reserved by Windows.`
        : (err as Error).message;
      logError('startPortal', 'system', err);
    }
  }

  return {
    ctx,
    server,
    url: `http://${host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host}:${port}`,
    portalError,
    stop: async () => {
      clearInterval(schedule);
      await Promise.all([closeServer(server), portalServer ? closeServer(portalServer) : undefined]);
      ctx.db.close();
    },
  };
}

/** Portal only, for a dedicated always-on machine that shares the database with the desktop app.
 *  No staff API and no backup schedule (the desktop app keeps doing backups). */
export async function startPortalServer(o: { dbFile: string; backupDir: string; clientDir?: string } & PortalOptions) {
  const ctx = createContext(o.dbFile, o.backupDir);
  const server = createServer(createPortalApp(ctx, o.clientDir));
  const port = await listen(server, o.port, o.host);
  ctx.portalInfo = { enabled: true, urls: portalUrls(o.host, port) };
  return { ctx, server, urls: ctx.portalInfo.urls, stop: async () => { await closeServer(server); ctx.db.close(); } };
}
