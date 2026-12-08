import { api } from '../api';
import { useLoad } from '../components/ui';

interface LogEntry { at: string; user: string; routine: string; detail: string }

export function ErrorLogView() {
  const { data, error, reload } = useLoad(() => api.get<LogEntry[]>('/error-log'), []);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Error log</h1>
          <p>Technical details of failures users saw as plain-language messages. Newest first; review monthly.</p>
        </div>
        <button className="btn" onClick={reload}>Refresh</button>
      </div>
      {error && <div className="notice bad">{error}</div>}
      <div className="card">
        <div className="table-wrap">
          <table>
            <thead><tr><th>When</th><th>User</th><th>Routine</th><th>Detail</th></tr></thead>
            <tbody>
              {data?.map((e, i) => (
                <tr key={i}>
                  <td style={{ whiteSpace: 'nowrap' }}>{e.at ? new Date(e.at).toLocaleString('en-GB') : '—'}</td>
                  <td>{e.user}</td>
                  <td className="mono">{e.routine}</td>
                  <td><details><summary>{e.detail.split('\n')[0]}</summary><pre className="mono" style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0', color: 'var(--ink-3)' }}>{e.detail}</pre></details></td>
                </tr>
              ))}
            </tbody>
          </table>
          {data?.length === 0 && <div className="empty">No errors have been logged.</div>}
        </div>
      </div>
    </>
  );
}
