import { useState } from 'react';
import type { ApplicantSummary, PortalAccountSummary, PortalInfo } from '../../../shared/types';
import { api, qs } from '../api';
import { fmtDate, Modal, useFeedback, useLoad } from '../components/ui';
import { PortalAccountActions } from '../components/PortalAccountActions';

/** Every applicant portal account, with the portal's address for HR to share. */
export function PortalAccountsView() {
  const { data: info } = useLoad(() => api.get<PortalInfo>('/portal-info'), []);
  const { data: accounts, error, loading, reload } = useLoad(() => api.get<PortalAccountSummary[]>('/portal-accounts'), []);
  const [search, setSearch] = useState('');
  const [linking, setLinking] = useState<PortalAccountSummary | null>(null);
  const { toast } = useFeedback();

  const q = search.trim().toLowerCase();
  const shown = (accounts ?? []).filter((a) => !q || a.email.includes(q) || a.applicantName?.toLowerCase().includes(q) || a.nationalId?.toLowerCase().includes(q));

  const unlink = async (a: PortalAccountSummary) => {
    try {
      await api.post(`/portal-accounts/${a.accountId}/unlink`);
      toast(`${a.email} unlinked from ${a.applicantName}. The applicant record stays.`);
      reload();
    } catch (err) { toast((err as Error).message, true); }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Portal accounts</h1>
          <p>Applicants who registered on the self-service portal. They keep their own profile up to date and apply for open vacancies.</p>
        </div>
      </div>

      <div className="card">
        <h2>Portal address</h2>
        {info?.enabled ? (
          <>
            <p className="muted" style={{ margin: '6px 0 10px' }}>Share this address with applicants (job adverts, the company website, a notice at the branch). It works while this program is open.</p>
            <div className="chips">{info.urls.map((u) => <a key={u} className="chip static mono" href={u} target="_blank" rel="noreferrer">{u}</a>)}</div>
          </>
        ) : (
          <p className="muted" style={{ marginTop: 6 }}>The portal is not running on this computer. It may be turned off in config.json, its port may be in use, or it may run on a separate portal server.</p>
        )}
      </div>

      <div className="card">
        <div className="card-head">
          <h2>{accounts ? `${accounts.length} account${accounts.length === 1 ? '' : 's'}` : 'Accounts'}</h2>
          <input className="input" style={{ maxWidth: 300 }} placeholder="Search email, name or National ID" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search accounts" />
        </div>
        {error && <div className="notice bad">{error}</div>}
        <div className="table-wrap">
          <table>
            <thead><tr><th>Email</th><th>Applicant</th><th>Registered</th><th>Last sign-in</th><th className="num">Applications</th><th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.accountId}>
                  <td>{a.email}</td>
                  <td>
                    {a.applicantId
                      ? <><a href={`#/applicants/${a.applicantId}`}>{a.applicantName}</a><div className="muted mono">{a.nationalId}</div></>
                      : <span className="muted">Profile not filled in</span>}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(a.createdAt)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{a.lastLoginAt ? fmtDate(a.lastLoginAt) : <span className="muted">Never</span>}</td>
                  <td className="num">{a.applications}</td>
                  <td>
                    <div className="row" style={{ gap: 4 }}>
                      {a.isActive ? <span className="badge ok">Active</span> : <span className="badge bad">Disabled</span>}
                      {a.isLocked && <span className="badge warn">Locked</span>}
                    </div>
                  </td>
                  <td>
                    <div className="row" style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                      {a.applicantId
                        ? <button type="button" className="btn sm ghost" onClick={() => unlink(a)}>Unlink</button>
                        : <button type="button" className="btn sm" onClick={() => setLinking(a)}>Link to applicant</button>}
                      <PortalAccountActions account={a} onChange={reload} />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && shown.length === 0 && <div className="empty">{accounts?.length ? 'No accounts match.' : 'No applicant has registered on the portal yet.'}</div>}
        </div>
      </div>

      {linking && <LinkApplicant account={linking} onClose={() => setLinking(null)} onDone={() => { setLinking(null); reload(); }} />}
    </>
  );
}

/** Attach a new portal account to a record HR captured earlier, after confirming it is the same person. */
function LinkApplicant({ account, onClose, onDone }: { account: PortalAccountSummary; onClose: () => void; onDone: () => void }) {
  const { toast } = useFeedback();
  const [search, setSearch] = useState('');
  const { data: results } = useLoad(
    () => (search.trim().length >= 2 ? api.get<ApplicantSummary[]>(`/applicants${qs({ search })}`) : Promise.resolve([])), [search]);
  const candidates = (results ?? []).filter((r) => !r.hasPortalAccount).slice(0, 8);

  const link = async (a: ApplicantSummary) => {
    try {
      await api.post(`/portal-accounts/${account.accountId}/link`, { applicantId: a.applicantId });
      toast(`${account.email} now manages ${a.firstName} ${a.surname}'s record.`);
      onDone();
    } catch (err) { toast((err as Error).message, true); }
  };

  return (
    <Modal title={`Link ${account.email}`} onClose={onClose} wide>
      <p className="muted" style={{ marginBottom: 12 }}>
        Use this when someone HR captured from a paper or emailed CV registers on the portal. Check their ID first:
        once linked, they can see and edit that record.
      </p>
      <input className="input" autoFocus placeholder="Search name or National ID" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search applicants" />
      <div className="stack" style={{ marginTop: 12 }}>
        {candidates.map((a) => (
          <div key={a.applicantId} className="row" style={{ justifyContent: 'space-between' }}>
            <span>{a.firstName} {a.surname} <span className="muted mono">{a.nationalId}</span></span>
            <button type="button" className="btn sm" onClick={() => link(a)}>Link</button>
          </div>
        ))}
        {search.trim().length >= 2 && results && candidates.length === 0 && <p className="muted">No applicant without a portal account matches.</p>}
      </div>
      <div className="actions"><button type="button" className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}
