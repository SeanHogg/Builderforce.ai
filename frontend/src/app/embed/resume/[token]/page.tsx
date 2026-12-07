import { PublicResumeView } from '@/components/resume/PublicResumeView';

// The token is a revocable credential: never serve a cached render of it.
export const dynamic = 'force-dynamic';

export default async function EmbeddedResumePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return PublicResumeView({ token, embedded: true });
}
