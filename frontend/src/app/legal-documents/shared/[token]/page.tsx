import { LegalDocumentShareViewer } from '@/components/legal/LegalDocumentShareViewer';

// The token is a revocable credential: never serve a cached render of it.
export const dynamic = 'force-dynamic';

/**
 * `/legal-documents/shared/<token>` — where an external recipient opens a
 * shared legal file.
 *
 * Unauthenticated by construction, same reasoning as `/sign/<token>`: the
 * recipient has no session, so the token IS the credential and the row it
 * resolves to reports the tenant rather than the caller asserting one.
 */
export default async function LegalDocumentSharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <LegalDocumentShareViewer token={token} />;
}
