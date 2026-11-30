import { apiRequest } from './apiClient';

/**
 * READ a retained attachment that the browser could not.
 *
 * A dropped file the browser could not read keeps its bytes (`attachmentSource.ts`): in
 * the workspace's private storage once uploaded (`sourceFileKey`), or still on this device,
 * when they go up with the request as `dataUrl`. The server hands the file to the
 * multimodal pool with an OCR use case and returns Markdown, which the canvas turns into a
 * `document`.
 */
export interface AttachmentRead {
  markdown: string;
  fileName: string;
  sourceFileKey: string | null;
  model: string | null;
}

export async function readAttachmentSource(input: {
  sourceFileKey?: string;
  dataUrl?: string;
  fileName?: string;
}): Promise<AttachmentRead> {
  return apiRequest<AttachmentRead>('/api/creative/attachments/read', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
}
