import { useState } from 'react';
import type { SessionUser } from '../../../shared/types';
import { api } from '../api';
import { fmtDate, useFeedback, useLoad } from '../components/ui';
import { useSession } from '../session';

interface BackupFile { name: string; kind: string; sizeBytes: number; createdAt: string }

const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);
const time = (iso: string) => `${fmtDate(iso)} ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

export function BackupView() {
  const { confirm, toast } = useFeedback();
  const { setUser, logout } = useSession();
  const { data, error, reload } = useLoad(() => api.get<BackupFile[]>('/backups'), []);
  const [busy, setBusy] = useState(false);

  const backupNow = async () => {
    setBusy(true);
    try {
      const b = await api.post<BackupFile>('/backups');
      toast(`Backup created: ${b.name}`);
      reload();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (b: BackupFile) => {
    const ok = await confirm({
      title: 'Restore this backup?',
      message: (<>The database will be replaced with the copy from <strong>{time(b.createdAt)}</strong>. Changes made since then will be lost. The current database is copied aside first, so this can be undone. Other users will need to log in again.</>),
      confirmLabel: 'Restore',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await api.post<{ me: SessionUser | null }>('/backups/restore', { name: b.name });
      toast(`Restored the backup from ${time(b.createdAt)}.`);
      if (r.me) { setUser(r.me); reload(); } else logout();
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Backup and restore</h1>
          <p>A daily copy is taken automatically (last 14 kept) and a weekly copy on Sundays (last 8 kept). Take a manual backup before major changes.</p>
        </div>
        <button className="btn primary" onClick={backupNow} disabled={busy}>Back up now</button>
      </div>
      {error && <div className="notice bad">{error}</div>}
      <div className="notice info" style={{ marginBottom: 16 }}>Copy the weekly backups to an external drive or cloud storage. A restore should be tested once each quarter.</div>
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>Taken</th><th>Type</th><th>File</th><th className="num">Size</th><th></th></tr></thead>
            <tbody>
              {data?.map((b) => (
                <tr key={b.name}>
                  <td>{time(b.createdAt)}</td>
                  <td><span className={`badge ${b.kind === 'pre-restore' ? 'warn' : ''}`}>{b.kind}</span></td>
                  <td className="mono" style={{ wordBreak: 'break-all' }}>{b.name}</td>
                  <td className="num">{size(b.sizeBytes)}</td>
                  <td style={{ textAlign: 'right' }}><button className="btn sm" onClick={() => restore(b)} disabled={busy}>Restore</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {data?.length === 0 && <div className="empty">No backups yet.</div>}
        </div>
      </div>
    </>
  );
}
