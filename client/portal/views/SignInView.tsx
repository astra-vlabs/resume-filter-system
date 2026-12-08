import { useState, type FormEvent } from 'react';
import type { FieldErrors, PortalAccount } from '../../../shared/types';
import { ApiError } from '../../src/api';
import { Field } from '../../src/components/ui';
import { api } from '../portalApi';
import { usePortal } from '../session';

type Result = { token: string; account: PortalAccount };

const withNext = (path: string, next?: string) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);

export function SignInView({ next, notice }: { next?: string; notice?: string }) {
  const { signIn } = usePortal();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) { setError('Enter your email and password.'); return; }
    setBusy(true);
    setError('');
    try {
      const r = await api.post<Result>('/login', { email, password });
      signIn(r.token, r.account, r.account.hasProfile ? next : withNext('/profile', next));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="narrow" style={{ maxWidth: 400 }} onSubmit={submit} noValidate>
      <div className="page-head"><div><h1>Sign in</h1><p>{notice ?? 'Welcome back.'}</p></div></div>
      <div className="card stack">
        <Field label="Email" htmlFor="email">
          <input id="email" type="email" className="input" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" htmlFor="password">
          <input id="password" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <div className="notice bad" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </div>
      <p className="muted" style={{ marginTop: 14, textAlign: 'center' }}>
        New here? <a href={`#${withNext('/register', next)}`}>Create an account</a>
      </p>
      <p className="hint" style={{ marginTop: 6, textAlign: 'center' }}>Forgot your password? Contact Simbisa Brands HR. They will confirm who you are and give you a temporary one.</p>
    </form>
  );
}

export function RegisterView({ next }: { next?: string }) {
  const { signIn } = usePortal();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) { setErrors({ confirm: 'The passwords do not match.' }); return; }
    setErrors({});
    setBusy(true);
    try {
      const r = await api.post<Result>('/register', { email, password });
      // A new account has no profile yet; after the profile, return to the job they came from.
      signIn(r.token, r.account, withNext('/profile', next));
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="narrow" style={{ maxWidth: 400 }} onSubmit={submit} noValidate>
      <div className="page-head"><div><h1>Create an account</h1><p>One account lets you apply for any Simbisa Brands job and follow your applications.</p></div></div>
      <div className="card stack">
        <Field label="Email" required error={errors.email} htmlFor="email" hint="You sign in with this, and HR may contact you on it.">
          <input id="email" type="email" className={`input ${errors.email ? 'invalid' : ''}`} autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" required error={errors.password} hint="At least 8 characters" htmlFor="password">
          <input id="password" type="password" className={`input ${errors.password ? 'invalid' : ''}`} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Field label="Confirm password" required error={errors.confirm} htmlFor="confirm">
          <input id="confirm" type="password" className={`input ${errors.confirm ? 'invalid' : ''}`} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {error && <div className="notice bad" role="alert">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy} style={{ width: '100%' }}>{busy ? 'Creating…' : 'Create account'}</button>
      </div>
      <p className="muted" style={{ marginTop: 14, textAlign: 'center' }}>
        Already registered? <a href={`#${withNext('/signin', next)}`}>Sign in</a>
      </p>
    </form>
  );
}
