import type { Metadata } from 'next';
import { SignInDialogProvider } from '@/components/auth/signIn/SignInDialogProvider';
import { SpawnShell } from '@/components/spawn/SpawnShell';
import { catalogPageMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  return catalogPageMetadata('spawn.meta', '/spawn');
}

/** Spawn (served at spawn.builderforce.ai): its own chrome and one sign-in pop-up for every page in it. */
export default function SpawnLayout({ children }: { children: React.ReactNode }) {
  return (
    <SignInDialogProvider>
      <SpawnShell>{children}</SpawnShell>
    </SignInDialogProvider>
  );
}
