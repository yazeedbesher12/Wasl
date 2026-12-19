
'use client';

import { useSearchParams } from 'next/navigation';
import { ActionLink, EmptyState, Surface } from '@/components/design-system';
import { Account } from '@/components/school/account';
import { TeacherAssessment,TeacherSubmission } from './assessment';
import { ContentDetails,TeacherClass } from './details';
import { TeacherEditor } from './editor';
import { definition,path,returnPath,teacherAreas,uuid,type Area } from './model';
import { TeacherDirectory,TeacherHeader,TeacherNotification,TeacherOverview } from './records';
import { useTeacherCopy } from './shell';
import { StaffSupport, staffSupportAreas, type StaffSupportArea } from '@/components/support/staff';
import { TeacherAiTools } from './ai-tools';

export function TeacherScreen({segments}:{segments:string[]}) {
  const {t} = useTeacherCopy();
  const params = useSearchParams();
  const query = params.toString();
  const [slug = 'dashboard',id,mode,extra] = segments;
  const area = (slug === 'settings' ? 'profile' : slug) as Area;
  const back = returnPath(params.get('from'),area);
  const missing = () => <><TeacherHeader area="dashboard" title={t('recordUnavailable')} /><Surface>
    <EmptyState title={t('recordUnavailable')} actions={<ActionLink href={path('dashboard')}>{t('overview')}</ActionLink>} />
  </Surface></>;
  if (!teacherAreas.includes(area) || extra) return missing();
  if (area === 'dashboard') return id ? missing() : <TeacherOverview />;
  if (area === 'ai') return id ? missing() : <TeacherAiTools />;
  if (staffSupportAreas.includes(area as StaffSupportArea)) return mode ? missing() : <StaffSupport area={area as StaffSupportArea} id={id} />;
  if (area === 'profile') return id ? missing() : <Account
    frameClass="teacher-flow teacher-editor" formClass="teacher-form"
    header={actions => <TeacherHeader area="profile" description={t('profileHelp')} actions={actions} />} />;
  if (!id) return <TeacherDirectory area={area} query={query} />;
  const config = definition(area);
  if (id === 'new' && !mode && config?.create?.includes('TEACHER')) return <TeacherEditor area={area} back={back} query={query} />;
  if (!uuid.test(id)) return missing();
  if (mode === 'edit' && config?.edit?.includes('TEACHER')) return <TeacherEditor area={area} id={id} back={back} query={query} />;
  if (mode) return missing();
  if (area === 'classes') return <TeacherClass id={id} back={back} query={query} />;
  if (area === 'assessments') return <TeacherAssessment id={id} back={back} />;
  if (area === 'submissions' || area === 'gradebook') return <TeacherSubmission id={id} back={back} />;
  if (area === 'notifications') return <TeacherNotification id={id} back={back} />;
  return config ? <ContentDetails area={area} id={id} back={back} /> : missing();
}
