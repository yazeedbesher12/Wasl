'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { LayoutGroup, motion } from 'motion/react';
import { ArtBadge, FloatingScene, pageArt, pageScene } from '@/components/edu-art';
import { Suspense, useEffect, useId, useRef } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, Ref, RefObject, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

const paths = {
  dashboard: 'M3 3h8v8H3z M13 3h8v5h-8z M13 10h8v11h-8z M3 13h8v8H3z',
  school: 'M3 21h18 M5 21V8l7-5 7 5v13 M10 21v-5h4v5 M10 10h4',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M22 21v-2a4 4 0 0 0-3-3.87 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z M16 3.2a4 4 0 0 1 0 7.6',
  plus: 'M12 5v14 M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M16 16l4 4',
  next: 'm9 18 6-6-6-6', previous: 'm15 18-6-6 6-6', back: 'm12 19-7-7 7-7 M5 12h14',
  menu: 'M4 6h16 M4 12h16 M4 18h16', close: 'm6 6 12 12 M18 6 6 18',
  check: 'm5 12 4 4L19 6', paused: 'M9 6v12 M15 6v12',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M2 12h20 M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20Z',
  logout: 'M10 17l5-5-5-5 M15 12H3 M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4',
  edit: 'm14 6 4 4 M4 20l4-.8L20 7l-3-3L5 16z',
  alert: 'M12 8v5 M12 17h.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  cap: 'm2 10 10-5 10 5-10 5z M6 12v5c3 3 9 3 12 0v-5 M22 10v7',
  calendar: 'M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4 M7 14h3 M14 14h3 M7 18h3',
  chat: 'M4 5h12v9H9l-5 4z M16 9h4v9l-3-2h-6v-2',
  star: 'M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.3 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z',
  route: 'M5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4 M19 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4 M5 16V9a3 3 0 0 1 3-3h3 M19 8v7a3 3 0 0 1-3 3h-3',
  clock: 'M12 7v5l3 2 M4 12a8 8 0 1 0 2.3-5.7 M4 4v4h4',
  flag: 'M5 21V4 M5 4h11l-2 4 2 4H5',
  upload: 'M12 16V4 M7 9l5-5 5 5 M4 20h16',
  attendance: 'M4 4h16v17H4z M8 2v4 M16 2v4 M4 9h16 M8 14l2.5 2.5L16 12',
  sparkle: 'M11 3l1.8 4.2L17 9l-4.2 1.8L11 15l-1.8-4.2L5 9l4.2-1.8z M18 14l.9 2.1L21 17l-2.1.9L18 20l-.9-2.1L15 17l2.1-.9z',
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

export function ActionGroup({ compact = false, children }: { compact?: boolean; children: ReactNode }) {
  return <div className={compact ? 'ds-actions ds-actions-compact' : 'ds-actions'}>{children}</div>;
}

export function ClampedText({ text, lines = 2 }: { text: string; lines?: 1 | 2 }) {
  return <bdi className={`ds-clamped-text ds-clamped-${lines}`} title={text}>{text}</bdi>;
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  // The route decides the artwork: /teacher/* gets a drifting scene, administrators a still icon.
  const [, area = '', section = 'dashboard'] = usePathname().split('/');
  const subject = area === 'admin' ? section || 'schools' : section;
  return <header className="ds-page-header" data-parallax-host="">
    <ArtBadge kind={pageArt(subject)} size="md" />
    <div className="ds-page-copy"><h1>{title}</h1>{description && <p>{description}</p>}</div>
    {area === 'teacher' && <div className="ds-page-scene"><FloatingScene scene={pageScene(subject)} parallax /></div>}
    {actions && <div className="ds-actions">{actions}</div>}
  </header>;
}
export function Breadcrumbs({ label, items }: { label: string; items: { title: ReactNode; href?: string }[] }) {
  return <nav aria-label={label} className="ds-breadcrumb"><ol>{items.map(({ title, href }, index) =>
    <li key={index}>{index > 0 && <Icon name="next" />}{href ? <Link href={href}>{title}</Link> : <span aria-current="page">{title}</span>}</li>)}</ol></nav>;
}

export function Surface({ title, description, actions, children, className = '', id }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return <section className={`ds-surface ${className}`} id={id} tabIndex={id ? -1 : undefined}>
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
export function TextField({ label, hint, error, ...input }: FieldProps & InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  const id = useId();
  return <div className="ds-field"><label htmlFor={id}>{label}</label>
    <input {...input} id={id} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? id + '-description' : undefined} />
    {(hint || error) && <small id={id + '-description'} className={error ? 'ds-field-error' : ''}>{error ?? hint}</small>}
  </div>;
}
export function SelectField({ label, hint, error, children, ...select }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return <div className="ds-field"><label htmlFor={id}>{label}</label><select {...select} id={id} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? id + '-description' : undefined}>{children}</select>
    {(hint || error) && <small id={id + '-description'} className={error ? 'ds-field-error' : ''}>{error ?? hint}</small>}
  </div>;
}

export function TextAreaField({ label, hint, error, ...input }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return <div className="ds-field"><label htmlFor={id}>{label}</label>
    <textarea {...input} id={id} aria-invalid={error ? true : undefined} aria-describedby={hint || error ? id + '-description' : undefined} />
    {(hint || error) && <small id={id + '-description'} className={error ? 'ds-field-error' : ''}>{error ?? hint}</small>}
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
export function Table({ label, columns, children, className = '', density = 'regular' }: { label: string; columns: string[]; children: ReactNode; className?: string; density?: 'regular' | 'compact' }) {
  return <div className={`ds-table-region ${className}`} data-density={density} role="region" aria-label={label} tabIndex={0}><table role="table">
    <thead role="rowgroup"><tr role="row">{columns.map(column => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr></thead><tbody role="rowgroup">{children}</tbody>
  </table></div>;
}

export function Pagination({ label, summary, previous, next }: { label: string; summary: ReactNode; previous: { label: string; href?: string }; next: { label: string; href?: string } }) {
  const backward = <><Icon name="previous" />{previous.label}</>;
  const forward = <>{next.label}<Icon name="next" /></>;
  return <nav className="ds-pagination" aria-label={label}><div className="ds-pagination-summary" role="status">{summary}</div><ActionGroup>
    {previous.href ? <ActionLink href={previous.href}>{backward}</ActionLink> : <Button disabled>{backward}</Button>}
    {next.href ? <ActionLink href={next.href}>{forward}</ActionLink> : <Button disabled>{forward}</Button>}
  </ActionGroup></nav>;
}

export function Metric({ label, value, icon, tone = 'brand' }: { label: string; value: ReactNode; icon: IconName; tone?: 'brand' | 'success' | 'warning' }) {
  return <div className="ds-metric"><span className={`ds-icon-tile ds-icon-tile-${tone}`}><Icon name={icon} /></span>
    <dl><dt>{label}</dt><dd>{value}</dd></dl></div>;
}

type NavigationItem = { href: string; label: string; icon: IconName; active: boolean };
type NavigationGroup = { label: string; items: NavigationItem[]; expandable?: boolean };
export function SideNavigation({ label, items, groups, onNavigate }: {
  label: string; items?: NavigationItem[]; groups?: NavigationGroup[]; onNavigate?: () => void;
}) {
  // Each navigation instance (sidebar, mobile drawer) gets its own layout group so the
  // active pill glides only within the list the person is looking at.
  const layout = useId();
  const links = (items: NavigationItem[]) => items.map(item => <Link href={item.href} key={item.href} onClick={onNavigate}
    aria-current={item.active ? 'page' : undefined}>
    {item.active && <motion.span layoutId="ds-nav-pill" className="ds-nav-pill" aria-hidden="true"
      transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
    <Icon name={item.icon} />{item.label}</Link>);
  return <LayoutGroup id={layout}><nav className="ds-nav" aria-label={label}>
    {items && links(items)}
    {groups?.map(group => group.expandable ? <details key={group.label} open={group.items.some(item => item.active) || undefined}>
      <summary>{group.label}</summary><div className="ds-nav">{links(group.items)}</div>
    </details> : <div key={group.label}>{links(group.items)}</div>)}
  </nav></LayoutGroup>;
}

function WorkspaceScroll({ main, pageParam }: { main: RefObject<HTMLElement | null>; pageParam?: string }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const page = pageParam ? params.get(pageParam) ?? '1' : '';
  const url = pathname + '?' + params.toString();
  const previous = useRef<{ pathname: string; page: string } | undefined>(undefined);
  const historyLocation = useRef<string | null>(null);
  useEffect(() => {
    const markHistoryNavigation = () => { historyLocation.current = window.location.pathname + window.location.search; };
    window.addEventListener('popstate', markHistoryNavigation);
    return () => window.removeEventListener('popstate', markHistoryNavigation);
  }, []);
  useEffect(() => {
    const from = previous.current;
    previous.current = { pathname, page };
    const isHistoryNavigation = historyLocation.current === window.location.pathname + window.location.search;
    historyLocation.current = null;
    // A short arrival for the new view. Animates the existing element (no remount), so
    // notices and form state owned by the shell survive the transition.
    if (from && (from.pathname !== pathname || from.page !== page) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      main.current?.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
        { duration: 360, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    if (!from || isHistoryNavigation || window.location.hash || (from.pathname === pathname && from.page === page)) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    main.current?.focus({ preventScroll: true });
  }, [main, page, pathname, url]);
  return null;
}

export function Workspace({ navigation, header, children, skipLabel, pageParam }: { navigation: ReactNode; header: ReactNode; children: ReactNode; skipLabel: string; pageParam?: string }) {
  const main = useRef<HTMLElement>(null);
  return <div className="ds-workspace">
    <Suspense fallback={null}><WorkspaceScroll main={main} pageParam={pageParam} /></Suspense>
    <a className="ds-skip" href="#workspace-content">{skipLabel}</a>
    <aside className="ds-sidebar">{navigation}</aside>
    <div className="ds-frame"><header className="ds-topbar">{header}</header>
      <main ref={main} className="ds-content" id="workspace-content" tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
