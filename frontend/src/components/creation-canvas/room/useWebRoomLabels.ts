import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { roomDesignerLabelsFrom, type RoomDesignerLabels } from '@builderforce/knowledge-graph-view';

/**
 * The ONE Room designer's words from the web catalog (`creationCanvas.surface.room.design`), key for key, for the Room design tab and
 * for the World's room. The designer fills a word with a gap itself.
 */
export function useWebRoomLabels(): RoomDesignerLabels {
  const t = useTranslations('creationCanvas.surface.room');
  return useMemo(() => roomDesignerLabelsFrom((key, english) => (english.includes('{') ? String(t.raw(key)) : t(key)), 'design', (counts) => t('design.summary', counts)), [t]);
}
