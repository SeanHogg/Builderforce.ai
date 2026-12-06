/**
 * The data-room stamp: ask the documents port to watermark a document for the reader the share names.
 *
 * Split out of `dataRoomSharing.ts` so the request the room builds (recipient label + room context) is one small,
 * testable seam. A `WatermarkError` from the port (a corrupt or encrypted PDF) propagates untouched — the room refuses
 * the document rather than serving it unstamped.
 */

import type { DocumentsPort } from '../documents/DocumentsPort';

export interface DataRoomStampShare {
  watermarkLabel: string | null;
  recipientEmail: string | null;
  roomName: string;
}

export async function stampDataRoomDocument(
  documents: DocumentsPort,
  bytes: Uint8Array,
  mime: string,
  share: DataRoomStampShare,
): Promise<{ bytes: Uint8Array; stamped: boolean }> {
  const result = await documents.watermark(bytes, {
    mime,
    label: share.watermarkLabel ?? share.recipientEmail ?? 'recipient',
    context: share.roomName,
  });
  return { bytes: result.bytes, stamped: result.outcome === 'stamped' };
}
