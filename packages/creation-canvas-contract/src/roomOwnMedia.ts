/** An office from a file holds pictures and models of the account's own only: the rest is left out, and counted. */
import type { CanvasRoomDesign } from './roomDocument.js';
import { canvasRoomDesignFrom } from './roomDesignRead.js';

/** How many pictures and models the pieces name, whether or not the room schema keeps them. */
const mediaIn = (pieces: readonly unknown[]): number => pieces.reduce<number>((count, piece) => {
  const { imageUrl, model } = (piece ?? {}) as { imageUrl?: unknown; model?: unknown };
  return count + (imageUrl ? 1 : 0) + (model ? 1 : 0);
}, 0);

/** The design a room document holds, with only the media `isOwn` knows, and how many pictures and models that leaves out. */
export function roomDesignOfOwnMedia(content: { furniture: readonly unknown[] }, isOwn: (url: string) => boolean): { design: CanvasRoomDesign; dropped: number } {
  const read = canvasRoomDesignFrom(content);
  const furniture = read.furniture.map(({ imageUrl, model, ...piece }) => ({
    ...piece,
    ...(imageUrl && isOwn(imageUrl) ? { imageUrl } : {}),
    ...(model && isOwn(model.url) ? { model } : {}),
  }));
  // Read once more: a piece that is nothing but its model goes with it.
  const design = canvasRoomDesignFrom({ ...read, furniture });
  return { design, dropped: mediaIn(content.furniture) - mediaIn(design.furniture) };
}
