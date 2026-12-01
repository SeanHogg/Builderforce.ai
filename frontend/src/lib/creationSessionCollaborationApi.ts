/** Client for a creation session's collaboration view: roster, role and viewport without the canvas graph. */
import { apiRequest } from './apiClient';
import type { CreationSessionDetail } from './builderforceApi';

export type CreationSessionCollaboration = Pick<CreationSessionDetail, 'role' | 'members' | 'currentUserId' | 'personalViewport'> & {
  session: Pick<CreationSessionDetail['session'], 'id' | 'canvasRevision' | 'branchParentSessionId'>;
};

export const creationSessionCollaborationApi = {
  get: (id: string): Promise<CreationSessionCollaboration> =>
    apiRequest(`/api/creation-sessions/${encodeURIComponent(id)}?view=collaboration`),
};
