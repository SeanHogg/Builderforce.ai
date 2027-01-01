import {
  accountUploadPath, canvasRoomDesignFrom, isRoomDesignDocument, isRoomDesignReadOnly, type CanvasRoomDesign,
} from '@builderforce/creation-canvas-contract';
import { AUTH_API_URL } from '@/lib/auth';

/** An office read from a file: what the session may have of it, or why it may have none. */
export type ReadOffice =
  | { design: CanvasRoomDesign; /** The pictures and models left out: they are not the account's own uploads. */ dropped: number }
  | { refused: 'notARoom' | 'newer' };

/** One of the account's own uploads, on the address the app reads them from. */
const isOwnMedia = (url: string): boolean =>
  accountUploadPath(url) !== null || (AUTH_API_URL !== '' && accountUploadPath(url, AUTH_API_URL) !== null);

/** How many pictures and models the pieces of a file name, whether or not the room schema keeps them. */
const mediaIn = (pieces: readonly unknown[]): number => pieces.reduce<number>((count, piece) => {
  const { imageUrl, model } = (piece ?? {}) as { imageUrl?: unknown; model?: unknown };
  return count + (imageUrl ? 1 : 0) + (model ? 1 : 0);
}, 0);

/** Reads a file's content as an office: only what the room schema knows of it, and only media of the account's own. */
export function readOfficeFile(content: unknown): ReadOffice {
  if (!isRoomDesignDocument(content)) return { refused: 'notARoom' };
  const read = canvasRoomDesignFrom(content);
  // A design whose newest fields were never read must not be written anywhere.
  if (isRoomDesignReadOnly(read)) return { refused: 'newer' };
  const furniture = read.furniture.map(({ imageUrl, model, ...piece }) => ({
    ...piece,
    ...(imageUrl && isOwnMedia(imageUrl) ? { imageUrl } : {}),
    ...(model && isOwnMedia(model.url) ? { model } : {}),
  }));
  // Read once more: a piece that is nothing but its model goes with it.
  const design = canvasRoomDesignFrom({ ...read, furniture });
  return { design, dropped: mediaIn(content.furniture) - mediaIn(design.furniture) };
}
