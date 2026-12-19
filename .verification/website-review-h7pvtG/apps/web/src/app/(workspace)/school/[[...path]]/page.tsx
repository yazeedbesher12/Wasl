
import { ApiWorkspace } from '@/components/connected/workspace';
import { isLegacy } from '@/components/school/model';
import { SchoolScreen } from '@/components/school/screen';
import { Suspense } from 'react';

export default async function Page({ params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  return isLegacy(path[0]) ? <ApiWorkspace role="school" path={path} /> :
    <Suspense><SchoolScreen path={path} /></Suspense>;
}
