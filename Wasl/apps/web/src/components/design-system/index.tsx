'use client';

import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

const paths = {
  dashboard: 'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
  school: 'M3 21h18 M5 21V8l7-5 7 5v13 M10 21v-5h4v5 M10 10h4',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M22 21v-2a4 4 0 0 0-3-3.87 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M16 3.2a4 4 0 0 1 0 7.6',
  plus: 'M12 5v14 M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M16 16l4 4',
  next: 'm9 18 6-6-6-6', back: 'm12 19-7-7 7-7 M5 12h14',
  menu: 'M4 6h16 M4 12h16 M4 18h16', close: 'm6 6 12 12 M18 6 6 18',
  check: 'm5 12 4 4L19 6', paused: 'M9 6v12 M15 6v12',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M2 12h20 M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z',
  logout: 'M10 17l5-5-5-5 M15 12H3 M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4',
  edit: 'm14 6 4 4 M4 20l4-.8L20 7l-3-3L5 16z',
  alert: 'M12 8v5 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  cap: 'm2 10 10-5 10 5-10 5z M6 12v5c3 3 9 3 12 0v-5 M22 10v7',
};

export type IconName = keyof typeof paths;
export function Icon({ name }: { name: IconName }) {
  return <svg className={`ds-icon ds-icon-${name}`} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

type Variant = 'primary' | 'secondary' | 'quiet' | 'danger';
const buttonClass = (variant: Variant) => `ds-button ds-button-${variant}`;
export function Button({ variant = 'secondary', className = '', type = 'button', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button {...props} type={type} className={`${buttonClass(variant)} ${className}`} />;
}
export function ActionLink({ href, children, variant = 'secondary', className = '' }: { href: string; children: ReactNode; variant?: Variant; className?: string }) {
  return <Link className={`${buttonClass(variant)} ${className}`} href={href}>{children}</Link>;
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return <header className="ds-page-header"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="ds-actions">{actions}</div>}</header>;
}
export function Breadcrumbs({ label, items }: { label: string; items: { title: ReactNode; href?: string }[] }) {
  return <nav aria-label={label} className="ds-breadcrumb"><ol>{items.map(({ title, href }, index) =>
    <li key={index}>{index > 0 && <Icon name="next" />}{href ? <Link href={href}>{title}</Link> : <span aria-current="page">{title}</span>}</li>)}</ol></nav>;
}

export function Surface({ title, description, actions, children, className = '' }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`ds-surface ${className}`}>
    {(title || description || actions) && <header className="ds-surface-head"><div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>{actions}</header>}
    {children}
  </section>;
}
type Tone = 'success' | 'warning' | 'neutral' | 'danger';
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`ds-badge ds-tone-${tone}`}><span aria-hidden="true" />{children}</span>;
}
export function Feedback({ tone = 'neutral', children, actions }: { tone?: Tone; children: ReactNode; actions?: ReactNode }) {
  return <div className={`ds-feedback ds-tone-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}><Icon name={tone === 'success' ? 'check' : 'alert'} /><div>{children}</div>{actions}</div>;
}
export function Loading({ label }: { label: string }) {
  return <div className="ds-loading" role="status"><span aria-hidden="true" />{label}</div>;
}
export function EmptyState({ icon = 'search', title, description, actions }: { icon?: IconName; title: string; description?: string; actions?: ReactNode }) {
  return <div className="ds-empty"><span className="ds-icon-tile"><Icon name={icon} /></span><h2>{title}</h2>{description && <p>{description}</p>}{actions}</div>;
}

type FieldProps = { label: string; hint?: string; error?: string };
export function TextField({ label, hint, error, ...input }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="ds-field"><label htmlFor={id}>{label}</label>
    <input {...input} id={id} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? id + '-description' : undefined} />
    {(hint || error) && <small id={id + '-description'} className={error ? 'ds-field-error' : ''}>{error ?? hint}</small>}
  </div>;
}
export function SelectField({ label, hint, children, ...select }: Omit<FieldProps, 'error'> & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return <div className="ds-field"><label htmlFor={id}>{label}</label><select {...select} id={id} aria-describedby={hint ? id + '-description' : undefined}>{children}</select>
    {hint && <small id={id + '-description'}>{hint}</small>}
  </div>;
}

export function Dialog({ title, closeLabel, onClose, busy = false, drawer = false, id, children }: { title: string; closeLabel: string; onClose: () => void; busy?: boolean; drawer?: boolean; id?: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    const workspace = dialog?.closest('.ds-root')?.querySelector('main');
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
      else workspace?.focus({ preventScroll: true });
    };
  }, []);
  return <dialog id={id} ref={ref} className={`ds-dialog ${drawer ? 'ds-dialog-drawer' : ''}`} aria-labelledby={titleId}
    onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}>
    <header><h2 id={titleId}>{title}</h2><Button variant="quiet" className="ds-icon-button" aria-label={closeLabel} disabled={busy} onClick={onClose}><Icon name="close" /></Button></header>
    {children}
  </dialog>;
}
export function Table({ label, columns, children, className = '' }: { label: string; columns: string[]; children: ReactNode; className?: string }) {
  return <div className={`ds-table-region ${className}`} role="region" aria-label={label} tabIndex={0}><table role="table">
    <thead role="rowgroup"><tr role="row">{columns.map(column => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr></thead><tbody role="rowgroup">{children}</tbody>
  </table></div>;
}

export function Pagination({ label, summary, previous, next }: { label: string; summary: string; previous: { label: string; href?: string }; next: { label: string; href?: string } }) {
  return <nav className="ds-pagination" aria-label={label}><span>{summary}</span><div className="ds-actions">
    {previous.href ? <ActionLink href={previous.href}>{previous.label}</ActionLink> : <Button disabled>{previous.label}</Button>}
    {next.href ? <ActionLink href={next.href}>{next.label}</ActionLink> : <Button disabled>{next.label}</Button>}
  </div></nav>;
}

export function Metric({ label, value, icon, tone = 'brand' }: { label: string; value: ReactNode; icon: IconName; tone?: 'brand' | 'success' | 'warning' }) {
  return <div className="ds-metric"><span className={`ds-icon-tile ds-icon-tile-${tone}`}><Icon name={icon} /></span>
    <dl><dt>{label}</dt><dd>{value}</dd></dl></div>;
}

export function SideNavigation({ label, items }: { label: string; items: { href: string; label: string; icon: IconName; active: boolean }[] }) {
  return <nav className="ds-nav" aria-label={label}>{items.map(item => <Link href={item.href} key={item.href}
    aria-current={item.active ? 'page' : undefined}><Icon name={item.icon} />{item.label}</Link>)}</nav>;
}

export function Workspace({ navigation, header, children, skipLabel }: { navigation: ReactNode; header: ReactNode; children: ReactNode; skipLabel: string }) {
  return <div className="ds-workspace">
    <a className="ds-skip" href="#workspace-content">{skipLabel}</a>
    <aside className="ds-sidebar">{navigation}</aside>
    <div className="ds-frame"><header className="ds-topbar">{header}</header>
      <main className="ds-content" id="workspace-content" tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
