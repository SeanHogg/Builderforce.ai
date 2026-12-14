import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { isLocalId } from '@builderforce/local-first';
import { isLocalCreationSession, legacyBoardId } from '@/domains/canvas/domain/boardId';
import { canvasLensSessionPath } from '@/lib/canvasLens';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function StudioSessionPage({ params, searchParams }: {
  params: Promise<{ sessionId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ sessionId }, query] = await Promise.all([params, searchParams]);
  const id = isLocalCreationSession(sessionId) ? legacyBoardId(sessionId) : sessionId;
  if (!isLocalId(id)) notFound();
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (Array.isArray(value)) for (const item of value) search.append(name, item);
    else if (value !== undefined) search.set(name, value);
  }
  redirect(canvasLensSessionPath('canvas', id, search));
}
