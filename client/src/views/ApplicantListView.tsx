import { useEffect, useState } from 'react';
import type { ApplicantSummary } from '../../../shared/types';
import { api, qs } from '../api';
import { fmtDate, useLoad } from '../components/ui';
import { navigate } from '../router';

export function ApplicantListView() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const { data, error, loading } = useLoad(() => api.get<ApplicantSummary[]>(`/applicants${qs({ search: query })}`), [query]);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Applicants</h1>
          <p>Search by name, national ID or skill. Select a row to view or update the record.</p>
        </div>
        <a className="btn primary" href="#/applicants/new">New applicant</a>
      </div>
      <div className="card">
        <div className="card-head">
          <input className="input" style={{ maxWidth: 360 }} placeholder="Search applicants…" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus aria-label="Search applicants" />
          <span className="muted">{data ? `${data.length} applicant${data.length === 1 ? '' : 's'}` : ''}</span>
        </div>
        {error && <div className="notice bad">{error}</div>}
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>National ID</th><th>Phone</th><th>Applied</th><th>Vacancy</th></tr></thead>
            <tbody>
              {data?.map((a) => (
                <tr key={a.applicantId} className="clickable" tabIndex={0} onClick={() => navigate(`/applicants/${a.applicantId}`)}
                  onKeyDown={(e) => { if (e.key === 'Enter') navigate(`/applicants/${a.applicantId}`); }}>
                  <td><strong>{a.surname}</strong>, {a.firstName}{a.hasPortalAccount && <span className="badge" style={{ marginLeft: 8 }} title="Manages their own profile on the applicant portal">Portal</span>}</td>
                  <td className="mono">{a.nationalId}</td>
                  <td>{a.phone}</td>
                  <td>{fmtDate(a.dateApplied)}</td>
                  <td>{a.vacancyTitle ?? <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data?.length === 0 && <div className="empty">{query ? 'No applicants match that search.' : 'No applicants captured yet.'}</div>}
        </div>
      </div>
    </>
  );
}
