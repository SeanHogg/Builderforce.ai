'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { isLocalWorkRoute } from '@/lib/localFirst/localWorkRoute';

/** The standalone device work surface does not mount the platform app shell. */
export function LocalWorkShellBoundary({ children, local }: { children: ReactNode; local: ReactNode }) {
  return isLocalWorkRoute(usePathname()) ? local : children;
}
