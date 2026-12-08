import { useState } from 'react';
import { APPLICATION_STATUSES, type Application, type ApplicationStatus, type PortalAccountSummary, type Vacancy } from '../../../shared/types';
import { api } from '../api';
import { fmtDate, Modal, useFeedback, useLoad } from './ui';
import { PortalAccountActions } from './PortalAccountActions';

/** HR's view of an applicant's portal sign-in and applications, on the applicant form. */
export function PortalCard({ applicantId, vacancies }: { applicantId: number; vacancies: Vacancy[] }) {
  const { toast, confirm } = useFeedback();
  const { data, error, reload } = useLoad(
    () => api.get<{ account: PortalAccountSummary | null; applications: Application[] }>(`/applicants/${applicantId}/portal`), [applicantId]);
  const [adding, setAdding] = useState(false);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try { await fn(); toast(done); reload(); } catch (err) { toast((err as Error).message, true); }
  };

  const setStatus = (a: Application, status: ApplicationStatus) =>
    run(() => api.post(`/applications/${a.applicationId}/status`, { status }), `${a.jobTitle}: marked ${status}. The applicant sees this in the portal.`);

  const remove = async (a: Application) => {
    if (!await confirm({ title: 'Delete application?', message: `The application for ${a.jobTitle} will be removed. The applicant record stays.`, confirmLabel: 'Delete', danger: true })) return;
    run(() => api.del(`/applications/${a.applicationId}`), `Application for ${a.jobTitle} deleted.`);
  };

  if (error) return <div className="card"><div className="notice bad">{error}</div></div>;
  if (!data) return null;
  const { account, applications } = data;
  const applied = new Set(applications.filter((a) => a.status !== 'Withdrawn').map((a) => a.vacancyId));
  const canAdd = vacancies.filter((v) => v.status === 'Open' && !applied.has(v.vacancyId!));

  return (
    <div className="card">
      <div className="card-head">
        <h2>Applicant portal</h2>
        {account && <PortalAccountActions account={account} onChange={reload} />}
      </div>

      {account ? (
        <div className="row" style={{ marginBottom: 16, gap: 12 }}>
          <span>Signs in as <strong>{account.email}</strong></span>
          {!account.isActive && <span className="badge bad">Disabled</span>}
          {account.isLocked && <span className="badge warn">Locked</span>}
          {account.mustChangePassword && <span className="badge">Temporary password</span>}
          <span className="muted">Registered {fmtDate(account.createdAt)} · last sign-in {account.lastLoginAt ? fmtDate(account.lastLoginAt) : 'never'}</span>
        </div>
      ) : (
        <p className="muted" style={{ marginBottom: 16 }}>No portal account. This applicant was captured by HR. If they register on the portal, link their account under <a href="#/applicants/portal">Applicants → Portal accounts</a>.</p>
      )}

      <div className="row" style={{ marginBottom: 8 }}>
        <h3>Applications</h3>
        <span className="spacer" />
        <button type="button" className="btn sm" onClick={() => setAdding(true)} disabled={!canAdd.length}>Add application</button>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Vacancy</th><th>Applied</th><th style={{ width: 170 }}>Status</th><th style={{ width: 40 }} /></tr></thead>
          <tbody>
            {applications.map((a) => (
              <tr key={a.applicationId}>
                <td>{a.jobTitle} <span className="muted">· {a.department}</span>{a.vacancyStatus === 'Closed' && <span className="badge" style={{ marginLeft: 6 }}>Vacancy closed</span>}</td>
                <td>{fmtDate(a.appliedAt)}</td>
                <td>
                  <select className="input" style={{ height: 30 }} value={a.status} aria-label={`Status for ${a.jobTitle}`}
                    onChange={(e) => setStatus(a, e.target.value as ApplicationStatus)}>
                    {APPLICATION_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </td>
                <td><button type="button" className="icon-btn" aria-label={`Delete application for ${a.jobTitle}`} onClick={() => remove(a)}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {applications.length === 0 && <div className="empty">No applications through the portal.</div>}
      </div>

      {adding && (
        <AddApplication vacancies={canAdd} onClose={() => setAdding(false)}
          onAdd={(vacancyId) => run(() => api.post(`/applicants/${applicantId}/applications`, { vacancyId }), 'Application added.').then(() => setAdding(false))} />
      )}
    </div>
  );
}

function AddApplication({ vacancies, onAdd, onClose }: { vacancies: Vacancy[]; onAdd: (id: number) => void; onClose: () => void }) {
  const [vacancyId, setVacancyId] = useState(vacancies[0]?.vacancyId ?? 0);
  return (
    <Modal title="Add application" onClose={onClose}>
      <p className="muted" style={{ marginBottom: 12 }}>Apply on the applicant's behalf, e.g. when they applied by email. They will see it in the portal.</p>
      <select className="input" value={vacancyId} onChange={(e) => setVacancyId(Number(e.target.value))} aria-label="Vacancy">
        {vacancies.map((v) => <option key={v.vacancyId} value={v.vacancyId}>{v.jobTitle} · {v.department}</option>)}
      </select>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn primary" onClick={() => onAdd(vacancyId)} disabled={!vacancyId}>Add</button>
      </div>
    </Modal>
  );
}
