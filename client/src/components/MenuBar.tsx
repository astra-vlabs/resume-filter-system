// The main menu: File · Applicants · Vacancies · Screening · Reports · Administration · Help.
// Items a role may not use are disabled, not hidden, so users see the system's full shape (blueprint §5).

import { useEffect, useRef, useState } from 'react';
import type { Role } from '../../../shared/types';
import { navigate } from '../router';
import { ADMIN, ALL, STAFF, useSession } from '../session';

interface Item { label: string; to?: string; action?: () => void; roles: Role[]; shortcut?: string }
type Entry = Item | 'sep';
interface Menu { label: string; items: Entry[] }

export function MenuBar() {
  const { can, logout } = useSession();
  const [open, setOpen] = useState<number | null>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const barRef = useRef<HTMLDivElement>(null);

  const menus: Menu[] = [
    { label: 'File', items: [
      { label: 'Home', to: '/', roles: ALL },
      { label: 'Change password…', to: '/account/password', roles: ALL },
      'sep',
      { label: 'Log out', action: logout, roles: ALL },
    ] },
    { label: 'Applicants', items: [
      { label: 'New applicant', to: '/applicants/new', roles: STAFF },
      { label: 'Find applicants', to: '/applicants', roles: STAFF },
      { label: 'Portal accounts', to: '/applicants/portal', roles: STAFF },
    ] },
    { label: 'Vacancies', items: [
      { label: 'New vacancy', to: '/vacancies/new', roles: STAFF },
      { label: 'Manage vacancies', to: '/vacancies', roles: STAFF },
    ] },
    { label: 'Screening', items: [
      { label: 'Filter and Score', to: '/screening', roles: STAFF },
    ] },
    { label: 'Reports', items: [
      { label: 'Shortlist report', to: '/reports/shortlist', roles: ALL },
      { label: 'Applicant list report', to: '/reports/applicants', roles: ALL },
    ] },
    { label: 'Administration', items: [
      { label: 'User accounts', to: '/admin/users', roles: ADMIN },
      { label: 'Backup and restore', to: '/admin/backup', roles: ADMIN },
      { label: 'Error log', to: '/admin/errors', roles: ADMIN },
    ] },
    { label: 'Help', items: [
      { label: 'User guide', to: '/help', roles: ALL },
    ] },
  ];

  useEffect(() => {
    if (open === null) return;
    const close = (e: MouseEvent) => { if (!barRef.current?.contains(e.target as Node)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    const hide = () => setOpen(null);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', hide);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); window.removeEventListener('resize', hide); };
  }, [open]);

  const show = (i: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setPos({ left: Math.min(r.left, window.innerWidth - 236), top: r.bottom + 4 });
    setOpen(i);
  };

  const run = (item: Item) => {
    setOpen(null);
    if (item.action) item.action();
    else if (item.to) navigate(item.to);
  };

  return (
    <div className="menubar" ref={barRef} role="menubar">
      {menus.map((m, i) => (
        <div key={m.label} className={`menu ${open === i ? 'open' : ''}`}>
          <button
            role="menuitem"
            aria-haspopup="true"
            aria-expanded={open === i}
            onClick={(e) => (open === i ? setOpen(null) : show(i, e.currentTarget))}
            onMouseEnter={(e) => { if (open !== null && open !== i) show(i, e.currentTarget); }}
          >
            {m.label}
          </button>
          {open === i && (
            <div className="menu-pop" role="menu" style={pos}>
              {m.items.map((it, k) =>
                it === 'sep' ? <hr key={k} /> : (
                  <button key={it.label} role="menuitem" disabled={!can(it.roles)} onClick={() => run(it)}
                    title={can(it.roles) ? undefined : 'Your role does not have access to this'}>
                    <span>{it.label}</span>
                    {!can(it.roles) && <span aria-hidden>🔒</span>}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
