import { useMemo } from 'react';
import { readTokenColors, type TokenColors } from '@builderforce/design-system/tokens';
import { useStageTokens } from '../tokens/useStageTokens';
import { ROOM_TOKENS, composeRoomPalette, type RoomPalette } from './roomSeating';

/** A host with no document (a server render): the roles resolve to the text colour, and the client re-reads. */
const UNRESOLVED = Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, 'currentColor'])) as TokenColors<typeof ROOM_TOKENS>;

/**
 * The room's palette for `theme`, READ from the `--stage-room-*` tokens on `<html>` (the theme attribute lives there)
 * and re-read when the theme flips or a token changes. The colours and the lighting come from the SAME synchronous read in the
 * SAME memo, keyed on the theme: when the theme flips there is never a frame with the old theme's colours under the new
 * lighting. `live` (the observer's read) is only the trigger to read again — it is never the source of a stale colour.
 */
export function useRoomPalette(theme: 'light' | 'dark'): RoomPalette {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  const live = useStageTokens(root, ROOM_TOKENS);
  return useMemo(() => {
    const colors = root ? readTokenColors(root, ROOM_TOKENS) : UNRESOLVED;
    return composeRoomPalette(colors, theme);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `live` only schedules a re-read.
  }, [root, theme, live]);
}
