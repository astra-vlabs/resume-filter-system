import { levelOfRank, type ScoredCandidate, type ScreeningResult, type Vacancy } from '../../../shared/types';
import { fmtScore, ScoreBar } from './ui';

export function CriteriaSummary({ v, held }: { v: Vacancy; held?: Set<string> }) {
  return (
    <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '8px 18px', margin: 0, fontSize: 13 }}>
      <dt className="muted">Minimum qualification</dt><dd style={{ margin: 0 }}>{levelOfRank(v.minQualRank)} (rank {v.minQualRank})</dd>
      <dt className="muted">Minimum experience</dt><dd style={{ margin: 0 }}>{v.minYears} year{v.minYears === 1 ? '' : 's'}</dd>
      <dt className="muted">Mandatory skills</dt>
      <dd style={{ margin: 0 }}><div className="chips">{v.mandatorySkills.length ? v.mandatorySkills.map((s) => <span key={s} className="chip static">{s}</span>) : <span className="muted">None</span>}</div></dd>
      <dt className="muted">Desirable skills</dt>
      <dd style={{ margin: 0 }}><div className="chips">{v.desirableSkills.length ? v.desirableSkills.map((s) => <span key={s} className={`chip static ${held?.has(s) ? 'held' : ''}`}>{s}</span>) : <span className="muted">None (skills score is 100 for every eligible applicant)</span>}</div></dd>
      <dt className="muted">Weights</dt>
      <dd style={{ margin: 0 }}>Qualifications <strong>{v.weightQual}</strong> · Experience <strong>{v.weightExp}</strong> · Skills <strong>{v.weightSkills}</strong></dd>
    </dl>
  );
}

export function Counts({ r }: { r: ScreeningResult }) {
  return (
    <div className="stats">
      <div className="stat"><div className="k">Screened</div><div className="v">{r.screened}</div></div>
      <div className="stat"><div className="k">Shortlisted</div><div className="v">{r.shortlisted}</div></div>
      <div className="stat"><div className="k">Rejected</div><div className="v">{r.rejected}</div></div>
    </div>
  );
}

export function RankedTable({ rows, bars = true }: { rows: ScoredCandidate[]; bars?: boolean }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th className="num">Rank</th><th>Name</th><th>National ID</th>
            <th className="num">Qualification</th><th className="num">Experience</th><th className="num">Skills</th>
            <th className="num">Total</th>{bars && <th style={{ width: 120 }} />}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.applicantId}>
              <td className="num"><strong>{c.rank}</strong></td>
              <td>{c.name}</td>
              <td className="mono">{c.nationalId}</td>
              <td className="num" title={`${levelOfRank(c.highestQualRank)}`}>{fmtScore(c.qualScore)}</td>
              <td className="num" title={`${c.yearsExperience} years`}>{fmtScore(c.expScore)}</td>
              <td className="num" title={c.desirableHeld.length ? `Desirable held: ${c.desirableHeld.join(', ')}` : 'No desirable skills held'}>{fmtScore(c.skillsScore)}</td>
              <td className="num"><strong>{fmtScore(c.totalScore)}</strong></td>
              {bars && <td style={{ verticalAlign: 'middle' }}><ScoreBar value={c.totalScore ?? 0} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RejectedTable({ rows }: { rows: ScoredCandidate[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Name</th><th>National ID</th><th>Highest qualification</th><th className="num">Years</th><th>Reason</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.applicantId}>
              <td>{c.name}</td>
              <td className="mono">{c.nationalId}</td>
              <td>{c.highestQualRank ? levelOfRank(c.highestQualRank) : '—'}</td>
              <td className="num">{c.yearsExperience}</td>
              <td>{c.rejectionReasons.map((r) => <span key={r} className="badge bad" style={{ marginRight: 4 }}>{r}</span>)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
