
import type { ReactNode } from 'react';
import { TeacherShell } from '@/components/teacher/shell';
import '@/components/design-system/theme.css';
import '@/components/teacher/teacher.css';

export default function TeacherLayout({ children }: { children: ReactNode }) {
  return <TeacherShell>{children}</TeacherShell>;
}
