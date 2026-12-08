import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

// ── Field ───────────────────────────────────────────────────────────
export function Field(props: { label: string; required?: boolean; error?: string; hint?: string; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={`field ${props.className ?? ''}`}>
      <label htmlFor={props.htmlFor}>
        {props.label}
        {props.required && <span className="req" aria-hidden>*</span>}
      </label>
      {props.children}
      {props.error ? <span className="field-error" role="alert">{props.error}</span> : props.hint ? <span className="hint">{props.hint}</span> : null}
    </div>
  );
}

// ── Skill list editor (chips) ────────────────────────────────────────
export function SkillListEditor({ value, onChange, placeholder, id, invalid }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string; id?: string; invalid?: boolean }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const parts = draft.split(/[;,]/).map((s) => s.trim()).filter(Boolean);
    const next = [...value];
    for (const p of parts) if (!next.some((x) => x.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setDraft('');
  };
  return (
    <div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input
          id={id}
          className={`input ${invalid ? 'invalid' : ''}`}
          value={draft}
          placeholder={placeholder ?? 'Type a skill and press Enter'}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        />
        <button type="button" className="btn sm" onClick={add} disabled={!draft.trim()}>Add</button>
      </div>
      {value.length > 0 && (
        <div className="chips">
          {value.map((s) => (
            <span className="chip" key={s}>
              {s}
              <button type="button" aria-label={`Remove ${s}`} onClick={() => onChange(value.filter((x) => x !== s))}>×</button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Score bar ───────────────────────────────────────────────────────
export function ScoreBar({ value }: { value: number }) {
  return <div className="scorebar" aria-hidden><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}

export const fmtScore = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toFixed(1));
export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
export const today = () => new Date().toISOString().slice(0, 10);

// ── Dialogs (confirm) and toasts ────────────────────────────────────
interface ConfirmOptions { title: string; message: ReactNode; confirmLabel?: string; danger?: boolean }
interface Toast { id: number; text: string; bad?: boolean }

const FeedbackContext = createContext<{
  confirm: (o: ConfirmOptions) => Promise<boolean>;
  toast: (text: string, bad?: boolean) => void;
}>({ confirm: async () => false, toast: () => {} });

export const useFeedback = () => useContext(FeedbackContext);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...o, resolve })), []);
  const toast = useCallback((text: string, bad?: boolean) => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 7000 : 4500);
  }, []);

  const close = (v: boolean) => { pending?.resolve(v); setPending(null); };

  return (
    <FeedbackContext.Provider value={{ confirm, toast }}>
      {children}
      {pending && <ConfirmDialog {...pending} onClose={close} />}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.bad ? 'bad' : ''}`}>{t.text}</div>)}
      </div>
    </FeedbackContext.Provider>
  );
}

function ConfirmDialog(p: ConfirmOptions & { onClose: (v: boolean) => void }) {
  const ok = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ok.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') p.onClose(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p]);
  return (
    <div className="backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) p.onClose(false); }}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title">{p.title}</h2>
        <div className="muted">{p.message}</div>
        <div className="actions">
          <button className="btn" onClick={() => p.onClose(false)}>Cancel</button>
          <button ref={ok} className={`btn ${p.danger ? 'danger' : 'primary'}`} onClick={() => p.onClose(true)}>{p.confirmLabel ?? 'OK'}</button>
        </div>
      </div>
    </div>
  );
}

export function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

// ── Async loader hook ───────────────────────────────────────────────
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    load()
      .then((d) => { if (live) { setData(d); setError(undefined); } })
      .catch((e: Error) => { if (live) setError(e.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, loading, reload: () => setTick((t) => t + 1), setData };
}
