import {
  accountUploadPath, isRoomDesignDocument, isRoomDesignReadOnly, roomDesignOfOwnMedia, type CanvasRoomDesign,
} from '@builderforce/creation-canvas-contract';
import { AUTH_API_URL } from '@/lib/auth';

/** An office read from a file: what the session may have of it, or why it may have none. */
export type ReadOffice =
  | { design: CanvasRoomDesign; /** The pictures and models left out: they are not the account's own uploads. */ dropped: number }
  | { refused: 'notARoom' | 'newer' };

/** One of the account's own uploads, on the address the app reads them from. */
export const isOwnMedia = (url: string): boolean =>
  accountUploadPath(url) !== null || (AUTH_API_URL !== '' && accountUploadPath(url, AUTH_API_URL) !== null);

/** Reads a file's content as an office: only what the room schema knows of it, and only media of the account's own. */
export function readOfficeFile(content: unknown): ReadOffice {
  if (!isRoomDesignDocument(content)) return { refused: 'notARoom' };
  const read = roomDesignOfOwnMedia(content, isOwnMedia);
  // A design whose newest fields were never read must not be written anywhere.
  return isRoomDesignReadOnly(read.design) ? { refused: 'newer' } : read;
}
