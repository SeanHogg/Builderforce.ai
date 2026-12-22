export type NdaState = 'not-required' | 'pending' | 'signed' | 'declined' | 'expired';

export function ndaStateFrom(requestId: number | null, status: string | null): NdaState {
  if (!requestId) return 'not-required';
  if (status === 'completed') return 'signed';
  if (status === 'declined') return 'declined';
  if (status === 'expired' || status === 'cancelled') return 'expired';
  return 'pending';
}
