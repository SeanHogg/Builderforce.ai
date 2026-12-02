import type { Metadata } from 'next';
import CreationSessionClient from '@/components/canvas/CreationSessionClient';

export const runtime = 'edge';

/** Someone's own board, guest or workspace — never an indexable page. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * A creation session seen through the MEDIA lens — the same board as
 * `/create/<sessionId>` (same id, same mounted canvas on the shell's stage), opened on
 * the board's video in the timeline editor. The bare `/media` beside this segment is
 * the public media kit. See `lib/canvasLens.ts`.
 */
export default async function MediaSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <CreationSessionClient sessionId={sessionId} lens="media" />;
}
