import { Suspense } from 'react';
import { SignInDialogProvider } from '@/components/auth/signIn/SignInDialogProvider';
import { CanvasBuildRoute } from '@/components/creation-canvas/CanvasBuildRoute';

/**
 * Canvas-native deep link for opening an existing Builder workspace. It carries its own sign-in
 * pop-up (the provider is page-scoped, so no other board pays for it) because a project needs a
 * workspace before it can be resolved — see `CanvasBuildRoute`.
 */
export default async function OpenCanvasBuildPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <SignInDialogProvider>
      <Suspense fallback={null}><CanvasBuildRoute projectRef={id} /></Suspense>
    </SignInDialogProvider>
  );
}
