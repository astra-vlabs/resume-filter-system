// Standalone server (browser access). The desktop app uses electron/main.ts instead.
// Also starts the applicant portal on PORTAL_PORT unless PORTAL=off.

import path from 'node:path';
import { logError } from './logic/errors';
import { startServer } from './start';

process.on('uncaughtException', (err) => logError('uncaughtException', undefined, err));
process.on('unhandledRejection', (err) => logError('unhandledRejection', undefined, err));

const dbFile = path.resolve(process.env.RFS_DB ?? 'data/ResumeFilterDB.sqlite');
const portalOn = (process.env.PORTAL ?? 'on').toLowerCase() !== 'off';

startServer({
  dbFile,
  backupDir: path.resolve(process.env.RFS_BACKUP_DIR ?? 'backups'),
  clientDir: path.resolve('dist/client'),
  port: Number(process.env.PORT ?? 3001),
  host: process.env.HOST ?? '127.0.0.1',
  portal: portalOn ? { port: Number(process.env.PORTAL_PORT ?? 8090), host: process.env.PORTAL_HOST ?? '0.0.0.0' } : undefined,
}).then(({ url, ctx, portalError }) => {
  console.log(`Resume Filter System (HR) on ${url}`);
  if (portalOn) console.log(portalError ? `Applicant portal NOT started: ${portalError}` : `Applicant portal on ${ctx.portalInfo.urls.join('  ')}`);
  console.log(`Database: ${dbFile}`);
});
