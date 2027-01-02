import { trackActivity } from '@/lib/activity/tracker';
import { creationSessionsApi } from '@/lib/builderforceApi';

/** Puts a session into the library's archive, or takes it out again: the one way, for the library and the World. */
export async function setSessionArchived(sessionId: string, archived: boolean): Promise<void> {
  await creationSessionsApi.update(sessionId, { status: archived ? 'archived' : 'active' });
  if (archived) trackActivity('creation_session_archived', { sessionId, metadata: { clientSurface: 'web' } });
}
