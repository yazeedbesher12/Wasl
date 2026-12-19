import { NewSchool } from '@/components/platform/school-profile';
import { directoryReturn } from '@/lib/platform/copy';

export default async function Page({ searchParams }: { searchParams: Promise<{ returnTo?: string | string[] }> }) {
  const { returnTo } = await searchParams;
  return <NewSchool directory={directoryReturn(returnTo)} />;
}
