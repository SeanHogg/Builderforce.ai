import type { Metadata } from 'next';
import CreationSessionClient from '@/components/canvas/CreationSessionClient';
import { SessionWorldAhead } from '@/components/creation-canvas/SessionWorldAhead';

/** Someone's own board, guest or workspace — never an indexable page. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function CreationSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <>
    <SessionWorldAhead />
    <CreationSessionClient sessionId={sessionId} lens="canvas" />
  </>;
}
