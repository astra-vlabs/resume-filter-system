import { useState } from 'react';
import { levelOfRank, type Vacancy } from '../../../shared/types';
import { api } from '../api';
import { useFeedback, useLoad } from '../components/ui';
import { navigate } from '../router';

type Row = Vacancy & { applicantCount: number };

export function VacancyListView() {
  const [status, setStatus] = useState<'' | 'Open' | 'Closed'>('Open');
  const { data, error, loading, reload } = useLoad(() => api.get<Row[]>(`/vacancies${status ? `?status=${status}` : ''}`), [status]);
  const { confirm, toast } = useFeedback();

  const toggle = async (v: Row) => {
    const next = v.status === 'Open' ? 'Closed' : 'Open';
    const ok = await confirm({
      title: `${next === 'Closed' ? 'Close' : 'Reopen'} vacancy?`,
      message: next === 'Closed' ? `${v.jobTitle} will no longer be available for screening. Its reports remain available.` : `${v.jobTitle} will be available for screening again.`,
      confirmLabel: next === 'Closed' ? 'Close vacancy' : 'Reopen',
    });
    if (!ok) return;
    try {
      await api.post(`/vacancies/${v.vacancyId}/status`, { status: next });
      toast(`${v.jobTitle} is now ${next.toLowerCase()}.`);
      reload();
    } catch (err) {
      toast((err as Error).message, true);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Vacancies</h1>
          <p>Each vacancy fixes the criteria and weights every applicant is measured against.</p>
        </div>
        <a className="btn primary" href="#/vacancies/new">New vacancy</a>
      </div>
      <div className="card">
        <div className="card-head">
          <div className="tabs" role="tablist" style={{ marginBottom: 0, borderBottom: 0 }}>
            {(['Open', 'Closed', ''] as const).map((s) => (
              <button key={s || 'all'} role="tab" aria-selected={status === s} onClick={() => setStatus(s)}>{s || 'All'}</button>
            ))}
          </div>
        </div>
        {error && <div className="notice bad">{error}</div>}
        <div className="table-wrap">
          <table>
            <thead><tr><th>Job title</th><th>Department</th><th>Minimums</th><th>Weights Q / E / S</th><th className="num">Linked</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {data?.map((v) => (
                <tr key={v.vacancyId} className="clickable" onClick={() => navigate(`/vacancies/${v.vacancyId}`)}>
                  <td><strong>{v.jobTitle}</strong></td>
                  <td>{v.department}</td>
                  <td>{levelOfRank(v.minQualRank)} · {v.minYears} yr{v.minYears === 1 ? '' : 's'} · {v.mandatorySkills.length} mandatory</td>
                  <td className="mono">{v.weightQual} / {v.weightExp} / {v.weightSkills}</td>
                  <td className="num">{v.applicantCount}</td>
                  <td><span className={`badge ${v.status === 'Open' ? 'ok' : ''}`}>{v.status}</span></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                    {v.status === 'Open' && <a className="btn sm" href={`#/screening?vacancy=${v.vacancyId}`}>Screen</a>}{' '}
                    <button className="btn sm ghost" onClick={() => toggle(v)}>{v.status === 'Open' ? 'Close' : 'Reopen'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data?.length === 0 && <div className="empty">No {status.toLowerCase()} vacancies.</div>}
        </div>
      </div>
    </>
  );
}
