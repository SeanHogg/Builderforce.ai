import InvitationAcceptClient from './InvitationAcceptClient';

// The token is a revocable credential: never serve a cached render of it.
export const dynamic = 'force-dynamic';

export default async function CreationInvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <InvitationAcceptClient token={token} />;
}
