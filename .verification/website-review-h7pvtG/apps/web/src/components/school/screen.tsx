
'use client';

import { useSearchParams } from 'next/navigation';
import { ActionLink, EmptyState, Surface } from '@/components/design-system';
import { Account } from './account';
import { idPattern, resources, safeBack } from './data';
import { Details, NotificationPreview } from './details';
import { Editor } from './editor';
import { href, isDirectory, resource } from './model';
import { AcademicHub, Overview } from './overview';
import { Directory, ScreenHeader } from './records';
import { useSchoolLanguage } from './state';
import { StaffSupport, staffSupportAreas, type StaffSupportArea } from '@/components/support/staff';

export function SchoolScreen({ path }: { path: string[] }) {
  const { t } = useSchoolLanguage();
  const params = useSearchParams();
  const query = params.toString();
  const [slug = 'dashboard', id, verb, extra] = path;
  const area = slug === 'classes' ? 'assignments' : slug;
  const missing = () => <><ScreenHeader title={t('recordUnavailable')} /><Surface>
    <EmptyState title={t('recordUnavailable')} actions={<ActionLink href={href('dashboard')}>{t('overview')}</ActionLink>} />
  </Surface></>;
  if (area === 'dashboard' && !id) return <Overview />;
  if ((area === 'profile' || area === 'settings') && !id) return <Account />;
  if (area === 'academics' && !id) return <AcademicHub />;
  if (staffSupportAreas.includes(area as StaffSupportArea)) {
    if (area === 'discussions' && id && !verb && idPattern.test(id)) return <StaffSupport area="discussions" id={id} manage />;
    return id ? missing() : <StaffSupport area={area as StaffSupportArea} manage />;
  }
  if ((!Object.hasOwn(resources,area) && !isDirectory(area)) || extra) return missing();
  const config = resource(area);
  const back = safeBack(area,params.get('from'));
  if (!id) return <Directory area={area} query={query} />;
  if (id === 'new' && !verb && config.create?.includes('SCHOOL_ADMIN')) return <Editor area={area} query={query} back={back} />;
  if (!idPattern.test(id)) return missing();
  if (verb === 'edit' && config.edit?.includes('SCHOOL_ADMIN')) return <Editor area={area} query={query} back={back} id={id} />;
  if (verb) return missing();
  return area === 'notifications' ? <NotificationPreview id={id} back={back} /> : <Details area={area} id={id} back={back} query={query} />;
}
