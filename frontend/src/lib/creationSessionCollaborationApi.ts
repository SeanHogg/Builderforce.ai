/** Client for a creation session's collaboration view: roster, role and viewport without the canvas graph. */
import { apiRequest } from './apiClient';
import type { CreationSessionDetail } from './builderforceApi';

export type CreationSessionCollaboration = Pick<CreationSessionDetail, 'role' | 'members' | 'currentUserId' | 'personalViewport'> & {
  session: Pick<CreationSessionDetail['session'], 'id' | 'canvasRevision' | 'branchParentSessionId'>;
};

export const creationSessionCollaborationApi = {
  /** 404: the person may not open it, or it was merged into another session (`readMergedInto`). The caller says either. */
  get: (id: string): Promise<CreationSessionCollaboration> =>
    apiRequest(`/api/creation-sessions/${encodeURIComponent(id)}?view=collaboration`, { expectedErrors: [404] }),
};
