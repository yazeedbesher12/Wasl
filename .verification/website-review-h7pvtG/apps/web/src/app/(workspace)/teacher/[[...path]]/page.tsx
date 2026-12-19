
import { Suspense } from 'react';
import { TeacherScreen } from '@/components/teacher/screen';

export default async function Page({ params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  return <Suspense><TeacherScreen segments={path} /></Suspense>;
}
