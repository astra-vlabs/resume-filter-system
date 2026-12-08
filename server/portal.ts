// Applicant portal on its own (no staff API), for a machine that stays on for applicants.
// Point RFS_DB at the same database file the HR desktop app uses.

import path from 'node:path';
import { logError } from './logic/errors';
import { startPortalServer } from './start';

process.on('uncaughtException', (err) => logError('uncaughtException', undefined, err));
process.on('unhandledRejection', (err) => logError('unhandledRejection', undefined, err));

const dbFile = path.resolve(process.env.RFS_DB ?? 'data/ResumeFilterDB.sqlite');

startPortalServer({
  dbFile,
  backupDir: path.resolve(process.env.RFS_BACKUP_DIR ?? 'backups'),
  clientDir: path.resolve('dist/client'),
  port: Number(process.env.PORTAL_PORT ?? 8090),
  host: process.env.PORTAL_HOST ?? '0.0.0.0',
}).then(({ urls }) => {
  console.log(`Applicant portal on ${urls.join('  ')}`);
  console.log(`Database: ${dbFile}`);
}).catch((err) => {
  console.error(`The applicant portal could not start: ${(err as Error).message}`);
  process.exit(1);
});
