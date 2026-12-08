import { useState, type FormEvent } from 'react';
import type { SessionUser } from '../../../shared/types';
import { api, ApiError } from '../api';
import { Field } from '../components/ui';

export function LoginView({ onLogin }: { onLogin: (token: string, user: SessionUser) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) { setError('Enter your username and password.'); return; }
    setBusy(true);
    setError('');
    try {
      const r = await api.post<{ token: string; user: SessionUser }>('/auth/login', { username, password });
      onLogin(r.token, r.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit} noValidate>
        <div className="card">
          <div className="brandmark"><span className="logo" aria-hidden>RF</span> Resume Filter System</div>
          <p className="sub">Simbisa Brands · HR Department</p>
          <div className="stack">
            <Field label="Username" htmlFor="username">
              <input id="username" className="input" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
            </Field>
            <Field label="Password" htmlFor="password">
              <input id="password" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            {error && <div className="notice bad" role="alert">{error}</div>}
            <div className="row" style={{ marginTop: 6 }}>
              <button className="btn primary" type="submit" disabled={busy} style={{ flex: 1 }}>{busy ? 'Signing in…' : 'Log in'}</button>
              <button className="btn" type="button" onClick={() => { setUsername(''); setPassword(''); setError(''); window.close(); }}>Exit</button>
            </div>
          </div>
        </div>
        <p className="hint" style={{ textAlign: 'center', marginTop: 14 }}>Three failed attempts lock the account until the Administrator resets it.</p>
      </form>
    </div>
  );
}
