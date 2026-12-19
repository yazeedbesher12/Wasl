import { SchoolDetails } from '@/components/platform/school-profile';
import { directoryReturn } from '@/lib/platform/copy';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ returnTo?: string | string[] }> };
export default async function Page({ params, searchParams }: Props) {
  const [{ id }, { returnTo }] = await Promise.all([params, searchParams]);
  return <SchoolDetails key={id} id={id} directory={directoryReturn(returnTo)} />;
}
