import { useState } from 'react';
import type { ScreeningResult, Vacancy } from '../../../shared/types';
import { api, ApiError } from '../api';
import { CriteriaSummary, Counts, RankedTable, RejectedTable } from '../components/Results';
import { Field, useLoad } from '../components/ui';
import { navigate } from '../router';

export function ScreeningView({ initialVacancy }: { initialVacancy?: number }) {
  const [vacancyId, setVacancyId] = useState<number | undefined>(initialVacancy);
  const [onlyLinked, setOnlyLinked] = useState(false);
  const [result, setResult] = useState<ScreeningResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState<number | null>(null);

  const { data: vacancies } = useLoad(() => api.get<Vacancy[]>('/vacancies?status=Open'), []);
  const vacancy = vacancies?.find((v) => v.vacancyId === vacancyId);

  const choose = (id?: number) => {
    setVacancyId(id);
    setResult(null);
    setError('');
    navigate(id ? `/screening?vacancy=${id}` : '/screening');
  };

  const run = async () => {
    if (!vacancyId) return;
    setBusy(true);
    setError('');
    const t = performance.now();
    try {
      setResult(await api.post<ScreeningResult>(`/screening/${vacancyId}`, { onlyLinked }));
      setElapsed(performance.now() - t);
    } catch (err) {
      setResult(null);
      setError(err instanceof ApiError ? err.message : 'Screening failed.');
    } finally {
      setBusy(false);
    }
  };

  const eligible = result?.candidates.filter((c) => c.eligible) ?? [];
  const rejected = result?.candidates.filter((c) => !c.eligible) ?? [];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Filter and Score</h1>
          <p>Stage 1 removes applicants who miss a minimum. Stage 2 scores and ranks the rest using the vacancy’s weights.</p>
        </div>
      </div>

      <div className="card">
        <div className="grid split">
          <Field label="Vacancy" htmlFor="vacancy" hint={vacancies?.length === 0 ? 'There are no open vacancies.' : undefined}>
            <select id="vacancy" className="input" value={vacancyId ?? ''} onChange={(e) => choose(Number(e.target.value) || undefined)}>
              <option value="">Select an open vacancy…</option>
              {vacancies?.map((v) => <option key={v.vacancyId} value={v.vacancyId}>{v.jobTitle} — {v.department}</option>)}
            </select>
          </Field>
          <div className="row" style={{ paddingBottom: 2 }}>
            <label className="check">
              <input type="checkbox" checked={onlyLinked} onChange={(e) => { setOnlyLinked(e.target.checked); setResult(null); }} />
              Only applicants who applied for this vacancy
            </label>
            <span className="spacer" />
            <button className="btn primary" onClick={run} disabled={!vacancyId || busy}>{busy ? 'Screening…' : 'Filter and Score'}</button>
          </div>
        </div>
        {vacancy && (
          <div style={{ marginTop: 18, paddingTop: 18, borderTop: '1px solid var(--line)' }}>
            <h3 style={{ marginBottom: 10 }}>Criteria</h3>
            <CriteriaSummary v={vacancy} />
          </div>
        )}
      </div>

      {error && <div className="notice bad" style={{ marginTop: 16 }} role="alert">{error}</div>}

      {result && (
        <div className="stack" style={{ marginTop: 16 }}>
          <div className="card">
            <div className="card-head">
              <h2>Results</h2>
              <div className="row">
                {elapsed !== null && <span className="hint">Screened in {(elapsed / 1000).toFixed(2)} s</span>}
                <button className="btn" onClick={() => navigate(`/reports/shortlist?vacancy=${vacancyId}${onlyLinked ? '&linked=1' : ''}`)} disabled={result.shortlisted === 0}>Print report</button>
              </div>
            </div>
            <Counts r={result} />
          </div>

          <div className="card">
            <div className="card-head"><h2>Shortlist</h2><span className="hint">Highest total first. Hover a score to see what produced it.</span></div>
            {eligible.length ? <RankedTable rows={eligible} /> : (
              <div className="notice warn">No candidates qualify for this vacancy. Every applicant screened failed at least one minimum requirement; see the reasons below.</div>
            )}
          </div>

          {rejected.length > 0 && (
            <div className="card">
              <div className="card-head"><h2>Rejected</h2><span className="hint">Each rejection lists the minimum that was not met.</span></div>
              <RejectedTable rows={rejected} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
