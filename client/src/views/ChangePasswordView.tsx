import { useState, type FormEvent } from 'react';
import type { FieldErrors, SessionUser } from '../../../shared/types';
import { api, ApiError } from '../api';
import { Field, useFeedback } from '../components/ui';
import { navigate } from '../router';
import { useSession } from '../session';

export function ChangePasswordView({ forced }: { forced?: boolean }) {
  const { setUser, logout } = useSession();
  const { toast } = useFeedback();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const local: FieldErrors = {};
    if (!current) local.currentPassword = 'Current password is required.';
    if (next.length < 8) local.password = 'Password must be at least 8 characters.';
    if (next !== confirm) local.confirm = 'The two new passwords do not match.';
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const u = await api.post<SessionUser>('/auth/change-password', { currentPassword: current, newPassword: next });
      toast('Password changed.');
      setUser(u);
      navigate('/');
    } catch (err) {
      if (err instanceof ApiError) setErrors({ ...err.fieldErrors, ...(Object.keys(err.fieldErrors).length ? {} : { form: err.message }) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card" onSubmit={submit} noValidate style={{ maxWidth: 440, boxShadow: forced ? 'var(--shadow)' : undefined }}>
      <h2>{forced ? 'Choose a new password' : 'Change password'}</h2>
      <p className="muted" style={{ margin: '6px 0 18px' }}>
        {forced ? 'You are using a temporary password. Choose your own before continuing.' : 'Use at least 8 characters.'}
      </p>
      <div className="stack">
        <Field label="Current password" htmlFor="cur" error={errors.currentPassword} required>
          <input id="cur" type="password" className={`input ${errors.currentPassword ? 'invalid' : ''}`} autoComplete="current-password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
        <Field label="New password" htmlFor="new" error={errors.password} required>
          <input id="new" type="password" className={`input ${errors.password ? 'invalid' : ''}`} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Confirm new password" htmlFor="conf" error={errors.confirm} required>
          <input id="conf" type="password" className={`input ${errors.confirm ? 'invalid' : ''}`} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </Field>
        {errors.form && <div className="notice bad">{errors.form}</div>}
        <div className="row">
          <button className="btn primary" disabled={busy}>Save password</button>
          {forced ? <button type="button" className="btn ghost" onClick={logout}>Log out</button>
            : <button type="button" className="btn ghost" onClick={() => history.back()}>Cancel</button>}
        </div>
      </div>
    </form>
  );
}
