import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { roomDesignerLabelsFrom, type RoomDesignerLabels } from '@builderforce/knowledge-graph-view';

/** The web catalog's Room designer words, as they are looked up. */
export const useRoomWords = () => useTranslations('creationCanvas.surface.room');

/** All the Room designer's words at once, for one that needs them only now and then. The designer fills a word with a gap itself. */
export function webRoomLabels(t: ReturnType<typeof useRoomWords>): RoomDesignerLabels {
  return roomDesignerLabelsFrom((key, english) => (english.includes('{') ? String(t.raw(key)) : t(key)), 'design', (counts) => t('design.summary', counts));
}

/**
 * The ONE Room designer's words from the web catalog (`creationCanvas.surface.room.design`), key for key, for the Room design tab and
 * for the World's room.
 */
export function useWebRoomLabels(): RoomDesignerLabels {
  const t = useRoomWords();
  return useMemo(() => webRoomLabels(t), [t]);
}
