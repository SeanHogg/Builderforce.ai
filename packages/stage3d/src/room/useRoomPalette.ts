import { useMemo } from 'react';
import { readTokenColors, type TokenColors } from '@builderforce/design-system/tokens';
import { useStageTokens } from '../tokens/useStageTokens';
import { ROOM_TOKENS, composeRoomPalette, type RoomPalette } from './roomSeating';

/** A host with no document (a server render): the roles resolve to the text colour, and the client re-reads. */
const UNRESOLVED = Object.fromEntries(Object.keys(ROOM_TOKENS).map((role) => [role, 'currentColor'])) as TokenColors<typeof ROOM_TOKENS>;

/**
 * The room's palette for `theme`, READ from the `--stage-room-*` tokens on `<html>` (the theme attribute lives there)
 * and re-read when the theme flips. The first render reads synchronously, so a surface never paints with no palette.
 */
export function useRoomPalette(theme: 'light' | 'dark'): RoomPalette {
  const root = typeof document !== 'undefined' ? document.documentElement : null;
  const live = useStageTokens(root, ROOM_TOKENS);
  const first = useMemo(() => (root ? readTokenColors(root, ROOM_TOKENS) : UNRESOLVED), [root, theme]);
  const colors = live ?? first;
  return useMemo(() => composeRoomPalette(colors, theme), [colors, theme]);
}
