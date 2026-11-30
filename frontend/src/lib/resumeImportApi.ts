import { apiRequest } from './apiClient';
import type { CanvasResumeDocument } from './canvasResume';

export type ResumeImportResult = { document: CanvasResumeDocument; sourceFileKey: string | null; provider: string; model: string };

export async function importResumeSource(file: File, extractedText?: string): Promise<ResumeImportResult> {
  const form = new FormData();
  form.append('file', file);
  if (extractedText?.trim()) form.append('text', extractedText.slice(0, 80_000));
  return apiRequest<ResumeImportResult>('/api/creative/resume/import', { method: 'POST', body: form });
}

/**
 * Escalate a canvas attachment that was never a browser `File` in the first
 * place — its bytes already live in the workspace's storage (`sourceFileKey`)
 * or go up with the request as base64 (`dataUrl`: still on this device, or a
 * legacy inline copy). Exactly one of the two must be given
 * (`attachmentSourceOf` picks it).
 */
export async function importResumeFromAttachment(params: {
  fileName: string;
  sourceFileKey?: string;
  dataUrl?: string;
}): Promise<ResumeImportResult> {
  const form = new FormData();
  form.append('fileName', params.fileName);
  if (params.sourceFileKey) form.append('sourceFileKey', params.sourceFileKey);
  if (params.dataUrl) form.append('dataUrl', params.dataUrl);
  return apiRequest<ResumeImportResult>('/api/creative/resume/import', { method: 'POST', body: form });
}
