import type { ReactNode } from 'react';
import { PlatformShell } from '@/components/platform/shell';
import '@/components/design-system/theme.css';
import './platform.css';

export default function Layout({ children }: { children: ReactNode }) {
  return <PlatformShell>{children}</PlatformShell>;
}
