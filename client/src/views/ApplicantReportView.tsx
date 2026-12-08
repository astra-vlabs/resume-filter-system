import { useState } from 'react';
import type { ApplicantSummary, Vacancy } from '../../../shared/types';
import { api, downloadCsv, qs } from '../api';
import { Field, fmtDate, useFeedback, useLoad } from '../components/ui';
import { ChartCard, ColumnChart, SERIES, ShareBar } from '../components/charts';

const MONTHS = 12;

/** Applicants per calendar month, every month between the first and last shown (at most the last 12). */
function perMonth(rows: ApplicantSummary[]) {
  const counts = new Map<string, number>();
  for (const a of rows) counts.set(a.dateApplied.slice(0, 7), (counts.get(a.dateApplied.slice(0, 7)) ?? 0) + 1);
  const keys = [...counts.keys()].sort();
  if (!keys.length) return { data: [], truncated: false };
  const [y0, m0] = keys[0].split('-').map(Number);
  const [y1, m1] = keys.at(-1)!.split('-').map(Number);
  const all: string[] = [];
  for (let y = y0, m = m0; y < y1 || (y === y1 && m <= m1); m === 12 ? (y++, m = 1) : m++) all.push(`${y}-${String(m).padStart(2, '0')}`);
  const shown = all.slice(-MONTHS);
  const label = (k: string, style: 'short' | 'long') =>
    new Date(`${k}-01T00:00:00`).toLocaleDateString('en-GB', style === 'short' ? { month: 'short' } : { month: 'long', year: 'numeric' });
  return {
    truncated: all.length > MONTHS,
    data: shown.map((k) => ({ label: label(k, 'short'), value: counts.get(k) ?? 0, detail: label(k, 'long') })),
  };
}

export function ApplicantReportView() {
  const { toast } = useFeedback();
  const [vacancyId, setVacancyId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const params = { vacancyId: vacancyId || undefined, from: from || undefined, to: to || undefined };

  const { data: vacancies } = useLoad(() => api.get<Vacancy[]>('/vacancies'), []);
  const { data, error, loading } = useLoad(() => api.get<ApplicantSummary[]>(`/reports/applicants${qs(params)}`), [vacancyId, from, to]);
  const vacancyName = vacancies?.find((v) => String(v.vacancyId) === vacancyId)?.jobTitle;

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Applicant list report</h1>
          <p>Filter by vacancy or by the date the application was received.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => downloadCsv(`/reports/applicants${qs({ ...params, format: 'csv' })}`).catch((e) => toast(e.message, true))}>Export CSV</button>
          <button className="btn primary" onClick={() => window.print()}>Print</button>
        </div>
      </div>

      <div className="card no-print" style={{ marginBottom: 16 }}>
        <div className="grid">
          <Field label="Vacancy" htmlFor="av">
            <select id="av" className="input" value={vacancyId} onChange={(e) => setVacancyId(e.target.value)}>
              <option value="">All vacancies</option>
              {vacancies?.map((v) => <option key={v.vacancyId} value={v.vacancyId}>{v.jobTitle}</option>)}
            </select>
          </Field>
          <Field label="Applied from" htmlFor="from"><input id="from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Applied to" htmlFor="to"><input id="to" type="date" className="input" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
      </div>

      {error && <div className="notice bad">{error}</div>}

      <article className="doc">
        <header className="doc-head">
          <div>
            <div className="org">Simbisa Brands · Human Resources</div>
            <h1 style={{ marginTop: 4 }}>Applicant list</h1>
            <p style={{ color: '#707070', marginTop: 2 }}>
              {vacancyName ?? 'All vacancies'}
              {(from || to) && ` · applied ${from ? `from ${fmtDate(from)}` : ''} ${to ? `to ${fmtDate(to)}` : ''}`}
            </p>
          </div>
          <div style={{ textAlign: 'right', fontSize: 12, color: '#707070' }}>
            <div>Generated {fmtDate(new Date().toISOString())}</div>
            <div>{data ? `${data.length} applicant${data.length === 1 ? '' : 's'}` : ''}</div>
          </div>
        </header>
        {data && data.length > 0 && (() => {
          const months = perMonth(data);
          const gender = ['Female', 'Male', 'Other'].map((g, i) => ({ label: g, value: data.filter((a) => a.gender === g).length, color: [SERIES[0], SERIES[2], SERIES[1]][i] }));
          const portal = data.filter((a) => a.hasPortalAccount).length;
          return (
            <div className="chart-grid" style={{ marginBottom: 18 }}>
              <ChartCard className="wide" title="Applications received per month"
                subtitle={`By date applied${months.truncated ? ' · last 12 months of the selection' : ''}`}>
                <ColumnChart ariaLabel="Applications received per month" unit=" applicants" data={months.data} height={180} />
              </ChartCard>
              <ChartCard title="Gender">
                <ShareBar ariaLabel="Applicants by gender" parts={gender} />
              </ChartCard>
              <ChartCard title="How they applied">
                <ShareBar ariaLabel="Applicants by channel" parts={[
                  { label: 'Applicant portal', value: portal, color: SERIES[0] },
                  { label: 'Captured by HR', value: data.length - portal, color: SERIES[1] },
                ]} />
              </ChartCard>
            </div>
          );
        })()}

        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>National ID</th><th>Gender</th><th>Phone</th><th>Email</th><th>Applied</th><th>Vacancy</th></tr></thead>
            <tbody>
              {data?.map((a) => (
                <tr key={a.applicantId}>
                  <td>{a.surname}, {a.firstName}</td>
                  <td className="mono">{a.nationalId}</td>
                  <td>{a.gender}</td>
                  <td>{a.phone}</td>
                  <td>{a.email}</td>
                  <td>{fmtDate(a.dateApplied)}</td>
                  <td>{a.vacancyTitle ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data?.length === 0 && <div className="empty">No applicants match these filters.</div>}
        </div>
      </article>
    </>
  );
}
