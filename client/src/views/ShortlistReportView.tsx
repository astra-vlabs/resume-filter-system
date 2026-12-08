import { levelOfRank, type ScoredCandidate, type ShortlistReport, type Vacancy } from '../../../shared/types';
import { api, downloadCsv, qs } from '../api';
import { RankedTable, RejectedTable } from '../components/Results';
import { BarChart, ChartCard, StackedBars } from '../components/charts';
import { Field, fmtDate, useFeedback, useLoad } from '../components/ui';
import { navigate } from '../router';

const TOP = 15;

/** Rejections per requirement; each missing mandatory skill is counted on its own. */
function rejectionCounts(rejected: ScoredCandidate[]) {
  const counts = new Map<string, number>();
  for (const c of rejected) {
    for (const reason of c.rejectionReasons) {
      const missing = /^(.*) missing$/.exec(reason);
      const keys = missing ? missing[1].split(', ').map((skill) => `Missing ${skill}`) : [reason];
      for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));
}

export function ShortlistReportView({ vacancyId, onlyLinked }: { vacancyId?: number; onlyLinked: boolean }) {
  const { toast } = useFeedback();
  const { data: vacancies } = useLoad(() => api.get<Vacancy[]>('/vacancies'), []);
  const { data: report, error, loading } = useLoad(
    () => (vacancyId ? api.get<ShortlistReport>(`/reports/shortlist/${vacancyId}${qs({ onlyLinked: onlyLinked || undefined })}`) : Promise.resolve(undefined)),
    [vacancyId, onlyLinked],
  );

  const go = (id: number | undefined, linked: boolean) => navigate(`/reports/shortlist${qs({ vacancy: id, linked: linked ? 1 : undefined })}`);

  const exportCsv = () => downloadCsv(`/reports/shortlist/${vacancyId}${qs({ onlyLinked: onlyLinked || undefined, format: 'csv' })}`).catch((e) => toast(e.message, true));

  const eligible = report?.candidates.filter((c) => c.eligible) ?? [];
  const rejected = report?.candidates.filter((c) => !c.eligible) ?? [];
  const v = report?.vacancy;

  return (
    <>
      <div className="page-head no-print">
        <div>
          <h1>Shortlist report</h1>
          <p>Recalculated from the vacancy’s current criteria each time it is opened.</p>
        </div>
        <div className="row">
          <button className="btn" onClick={exportCsv} disabled={!report}>Export CSV</button>
          <button className="btn primary" onClick={() => window.print()} disabled={!report}>Print</button>
        </div>
      </div>

      <div className="card no-print" style={{ marginBottom: 16 }}>
        <div className="grid split">
          <Field label="Vacancy" htmlFor="rv">
            <select id="rv" className="input" value={vacancyId ?? ''} onChange={(e) => go(Number(e.target.value) || undefined, onlyLinked)}>
              <option value="">Select a vacancy…</option>
              {vacancies?.map((x) => <option key={x.vacancyId} value={x.vacancyId}>{x.jobTitle}{x.status === 'Closed' ? ' (closed)' : ''}</option>)}
            </select>
          </Field>
          <label className="check" style={{ paddingBottom: 8 }}>
            <input type="checkbox" checked={onlyLinked} onChange={(e) => go(vacancyId, e.target.checked)} />
            Only applicants who applied for this vacancy
          </label>
        </div>
      </div>

      {error && <div className="notice bad">{error}</div>}
      {vacancyId && loading && <p className="muted">Preparing report…</p>}

      {report && v && (
        <article className="doc">
          <header className="doc-head">
            <div>
              <div className="org">Simbisa Brands · Human Resources</div>
              <h1 style={{ marginTop: 4 }}>Shortlist: {v.jobTitle}</h1>
              <p style={{ color: '#707070', marginTop: 2 }}>{v.department} department</p>
            </div>
            <div style={{ textAlign: 'right', fontSize: 12, color: '#707070' }}>
              <div>Generated {fmtDate(report.ranAt)} {new Date(report.ranAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
              <div>Prepared by {report.preparedBy}</div>
              <div>Vacancy status: {v.status}</div>
            </div>
          </header>

          <h3 style={{ marginTop: 0 }}>Criteria and weights used</h3>
          <dl>
            <dt>Minimum qualification</dt><dd>{levelOfRank(v.minQualRank)} (rank {v.minQualRank} of 7)</dd>
            <dt>Minimum experience</dt><dd>{v.minYears} year{v.minYears === 1 ? '' : 's'}</dd>
            <dt>Mandatory skills</dt><dd>{v.mandatorySkills.join(', ') || 'None'}</dd>
            <dt>Desirable skills</dt><dd>{v.desirableSkills.join(', ') || 'None'}</dd>
            <dt>Weights</dt><dd>Qualifications {v.weightQual} · Experience {v.weightExp} · Skills {v.weightSkills}</dd>
            <dt>Applicants screened</dt><dd>{onlyLinked ? 'Those who applied for this vacancy' : 'All applicants on record'}</dd>
          </dl>

          <div className="stats">
            <div className="stat"><div className="k">Screened</div><div className="v">{report.screened}</div></div>
            <div className="stat"><div className="k">Shortlisted</div><div className="v">{report.shortlisted}</div></div>
            <div className="stat"><div className="k">Rejected</div><div className="v">{report.rejected}</div></div>
          </div>

          {(eligible.length > 0 || rejected.length > 0) && (
            <div className="chart-grid">
              {eligible.length > 0 && (
                <ChartCard className="wide" title="How each total is made up"
                  subtitle={`Weighted points from each criterion; the bar is the total score.${eligible.length > TOP ? ` Top ${TOP} of ${eligible.length}.` : ''}`}>
                  <StackedBars ariaLabel="Score breakdown per shortlisted candidate" totalLabel="Total score"
                    series={[`Qualification (weight ${v.weightQual})`, `Experience (weight ${v.weightExp})`, `Skills (weight ${v.weightSkills})`]}
                    rows={eligible.slice(0, TOP).map((c) => ({
                      label: `${c.rank}. ${c.name}`,
                      parts: [(c.qualScore! * v.weightQual) / 100, (c.expScore! * v.weightExp) / 100, (c.skillsScore! * v.weightSkills) / 100],
                      total: c.totalScore!,
                    }))} />
                </ChartCard>
              )}
              {rejected.length > 0 && (
                <ChartCard className="wide" title="Why applicants were rejected" subtitle="An applicant can fail more than one requirement">
                  <BarChart ariaLabel="Rejected applicants by reason" unit=" applicants" data={rejectionCounts(rejected)} />
                </ChartCard>
              )}
            </div>
          )}

          <h3>Ranked candidates</h3>
          {eligible.length ? <RankedTable rows={eligible} bars={false} /> : <p>No candidates qualify for this vacancy.</p>}

          {rejected.length > 0 && (<><h3>Rejected applicants</h3><RejectedTable rows={rejected} /></>)}

          <p style={{ fontSize: 11.5, color: '#707070', marginTop: 18 }}>
            Scoring: qualification 70 at the minimum level plus 15 per level above (max 100); experience = years ÷ (minimum + 2) × 100 (max 100);
            skills = 60 + 40 × share of desirable skills held (100 if none listed). Total = weighted sum ÷ 100.
            This list is a recommendation; interview decisions rest with HR.
          </p>

          <div className="signatures">
            <div>Prepared by: {report.preparedBy}<br /><br />Signature &amp; date</div>
            <div>Approved by: HR Manager<br /><br />Signature &amp; date</div>
          </div>
        </article>
      )}

      {!vacancyId && <div className="empty card">Choose a vacancy to prepare its shortlist.</div>}
    </>
  );
}
