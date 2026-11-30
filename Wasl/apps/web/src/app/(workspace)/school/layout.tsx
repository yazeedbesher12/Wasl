
import type { ReactNode } from 'react';
import { SchoolShell } from '@/components/school/shell';
import '@/components/design-system/theme.css';
import '@/components/school/school.css';

export default function SchoolLayout({ children }: { children: ReactNode }) {
  return <SchoolShell>{children}</SchoolShell>;
}
