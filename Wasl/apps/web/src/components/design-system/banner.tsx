'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useApiSession } from '@/components/connected/session';
import { ConnectionThread, FloatingScene } from '@/components/edu-art';

type Tone = 'platform' | 'school' | 'teacher';
const greetings = {
  morning: ['صباح الخير', 'Good morning'],
  afternoon: ['نهارك سعيد', 'Good afternoon'],
  evening: ['مساء الخير', 'Good evening'],
} as const;

/**
 * Dashboard banner. Keeps the page's single h1 (the screen title) and adds a greeting,
 * today's date and role artwork. Administrators get the connection thread (firm,
 * one drawn moment); teachers get gently drifting study objects.
 */
export function RoleBanner({ tone, title, description, actions, chips }: {
  tone: Tone; title: ReactNode; description?: ReactNode; actions?: ReactNode; chips?: ReactNode;
}) {
  const { user, locale } = useApiSession();
  const ar = locale === 'ar';
  const [moment, setMoment] = useState<{ greet: keyof typeof greetings; today: string }>();
  useEffect(() => {
    const now = new Date();
    const hour = now.getHours();
    setMoment({
      greet: hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening',
      today: now.toLocaleDateString(ar ? 'ar' : 'en', { weekday: 'long', day: 'numeric', month: 'long' }),
    });
  }, [ar]);
  const first = user?.fullName.trim().split(/\s+/)[0];
  return <header className={`ds-banner ds-banner-${tone}`} data-parallax-host="">
    <div className="ds-banner-copy">
      {moment && <p className="ds-banner-greeting">{greetings[moment.greet][ar ? 0 : 1]}{first ? (ar ? '، ' : ', ') : ''}{first && <bdi>{first}</bdi>}</p>}
      <h1>{title}</h1>
      {description && <p className="ds-banner-text">{description}</p>}
      {(moment || chips) && <div className="ds-banner-meta">{chips}{moment && <span className="ds-banner-chip">{moment.today}</span>}</div>}
      {actions && <div className="ds-actions">{actions}</div>}
    </div>
    <div className="ds-banner-art" aria-hidden="true">
      {tone === 'platform' ? <ConnectionThread compact={false} /> : <FloatingScene scene={tone === 'teacher' ? 'teacher' : 'school'} parallax={tone === 'teacher'} />}
    </div>
  </header>;
}
