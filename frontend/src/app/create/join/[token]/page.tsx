import JoinCanvasClient from './JoinCanvasClient';

// The token is a revocable credential: never serve a cached render of it.
export const dynamic = 'force-dynamic';

export default async function CanvasJoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <JoinCanvasClient token={token} />;
}
