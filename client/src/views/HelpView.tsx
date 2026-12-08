import { QUALIFICATION_LEVELS } from '../../../shared/types';

export function HelpView() {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>User guide</h1>
          <p>Resume Filter System · Simbisa Brands HR Department</p>
        </div>
      </div>
      <div className="stack">
        <section className="card">
          <h2>The usual workflow</h2>
          <ol style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.8 }}>
            <li><strong>Vacancies → New vacancy.</strong> Enter the minimum qualification and years, the mandatory and desirable skills, and three weights totalling 100.</li>
            <li><strong>Applicants → New applicant.</strong> Capture personal details, then each qualification, job and skill on its tab.</li>
            <li><strong>Screening → Filter and Score.</strong> Choose the vacancy and run it. Rejected applicants show the reason they failed.</li>
            <li><strong>Print report.</strong> The shortlist shows the criteria and weights used and has signature lines for the preparer and the HR Manager.</li>
          </ol>
        </section>
        <section className="card">
          <h2>How scores are calculated</h2>
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table>
              <tbody>
                <tr><td><strong>Qualification</strong></td><td>70 if the highest qualification equals the minimum, plus 15 for each level above it, up to 100.</td></tr>
                <tr><td><strong>Experience</strong></td><td>Years of experience ÷ (minimum years + 2) × 100, up to 100. A job with no end date counts up to today.</td></tr>
                <tr><td><strong>Skills</strong></td><td>60 for holding all mandatory skills, plus 40 × the share of desirable skills held. If a vacancy lists no desirable skills, everyone eligible scores 100.</td></tr>
                <tr><td><strong>Total</strong></td><td>(Qualification weight × Qualification + Experience weight × Experience + Skills weight × Skills) ÷ 100.</td></tr>
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ marginTop: 12 }}>Scores are recalculated every time, so they always reflect the vacancy’s current criteria. Skills are compared without regard to case, but spelling must match.</p>
        </section>
        <section className="card">
          <h2>Qualification levels</h2>
          <div className="chips" style={{ marginTop: 10 }}>
            {QUALIFICATION_LEVELS.map((l) => <span key={l.rank} className="chip static">{l.rank}. {l.level}</span>)}
          </div>
        </section>
        <section className="card">
          <h2>Applicant portal</h2>
          <p className="muted" style={{ marginTop: 6 }}>
            Applicants can register on the self-service portal, keep their own profile up to date, apply for open vacancies and follow
            the outcome. Its address is under <strong>Applicants → Portal accounts</strong>; it is available while this program is open.
          </p>
          <ul style={{ margin: '10px 0 0', paddingLeft: 20, lineHeight: 1.8 }}>
            <li>Portal applicants are ordinary applicant records: search, edit, screen and report on them as usual. A <span className="badge">Portal</span> tag marks them.</li>
            <li>Applying through the portal links the applicant to the vacancy, so <em>only linked applicants</em> screening includes them.</li>
            <li>On the applicant's page, set each application to Shortlisted or Unsuccessful. The applicant sees the status; scores are never shown to them.</li>
            <li>Forgotten password: <strong>Temporary password</strong> on the applicant's page or in Portal accounts. They must change it when they sign in.</li>
            <li>Someone captured from a paper CV who then registers: use <strong>Link to applicant</strong> in Portal accounts after checking their ID.</li>
          </ul>
        </section>
        <section className="card">
          <h2>Accounts</h2>
          <p className="muted" style={{ marginTop: 6 }}>Three wrong passwords lock an account until the Administrator resets it. Menu items your role cannot use are shown but disabled.</p>
        </section>
      </div>
    </>
  );
}
