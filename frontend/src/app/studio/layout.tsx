import type { Metadata } from 'next';
import { SignInDialogProvider } from '@/components/auth/signIn/SignInDialogProvider';
import { catalogPageMetadata } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  return catalogPageMetadata('studio.meta', '/studio');
}

/** The Studio app (served at studio.builderforce.ai): one sign-in pop-up for every page in it. */
export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return <SignInDialogProvider>{children}</SignInDialogProvider>;
}
