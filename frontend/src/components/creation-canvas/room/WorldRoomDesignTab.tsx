import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { ROOM_DESIGNER_LABELS_EN, RoomDesignerRail, type RoomDesignerLabels, type RoomDesignerPorts } from '@builderforce/knowledge-graph-view/room-designer';
import { roomDesignSummary, type RoomFurnitureKind, type RoomLayoutId } from '@builderforce/creation-canvas-contract';
import { useRoomPalette } from '@builderforce/stage3d/palette';
import { uploadCanvasFile } from '@/lib/canvasMediaStore';
import { downloadJson } from '@/lib/download';
import { useTheme } from '@/lib/useTheme';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useRoomDesign } from './useRoomDesign';
import { useRoomPieceSelection } from './roomPieceSelection';

type Translate = ReturnType<typeof useTranslations>;

/** The ONE rail's words from the web catalog (`creationCanvas.surface.room.design`), key for key. */
function webRoomDesignerLabels(t: Translate): RoomDesignerLabels {
  const en = ROOM_DESIGNER_LABELS_EN;
  const words = Object.fromEntries(Object.entries(en).filter(([, value]) => typeof value === 'string').map(([key]) => [key, t(key)]));
  return {
    ...(words as Omit<RoomDesignerLabels, 'summary' | 'layout' | 'kind'>),
    summary: (counts) => t('summary', counts),
    layout: Object.fromEntries(Object.keys(en.layout).map((id) => [id, t(`layout.${id}`)])) as Record<RoomLayoutId | 'custom', string>,
    kind: Object.fromEntries(Object.keys(en.kind).map((kind) => [kind, t(`kind.${kind}`)])) as Record<RoomFurnitureKind, string>,
  };
}

/**
 * The World's Room design tab on the web canvas (agent-world.md §5.1, P6.1): the ONE Room designer
 * (`@builderforce/knowledge-graph-view/room-designer`, the same rail the VS Code World shows), no second 3D scene. The World
 * already draws the room and moves its furniture through the same `room.change`; `BoardAgentWorld`'s `RoomDesignProvider` hands
 * this tab that ONE reading and `RoomPieceSelectionProvider` the ONE picked piece. This file is only the web's half of the
 * contract: the catalog's words, and the canvas's storage, browser download and publish panel as the rail's ports. A read-only
 * viewer sees nothing here (the World's room stays read-only for them too).
 */
export function WorldRoomDesignTab() {
  const { theme } = useTheme();
  const palette = useRoomPalette(theme === 'light' ? 'light' : 'dark');
  const room = useRoomDesign();
  const selection = useRoomPieceSelection();
  const { canEdit } = useCanvasSessionFacts();
  const { openPublishPanel } = useCanvasActionGroup('publishing');
  const t = useTranslations('creationCanvas.surface.room.design');
  const labels = useMemo(() => webRoomDesignerLabels(t), [t]);
  const activeId = room.active?.id ?? null;
  const ports = useMemo<RoomDesignerPorts>(() => ({
    upload: async (file) => (await uploadCanvasFile(file))?.url ?? null,
    download: (design, fileName) => downloadJson(design, fileName),
    // A designed room goes on sale through the same publish panel as any card, for a viewer who may edit the board.
    ...(canEdit && activeId ? { sell: () => openPublishPanel(activeId) } : {}),
  }), [activeId, canEdit, openPublishPanel]);
  const rooms = useMemo(() => ({
    list: room.rooms.map((candidate) => ({
      id: candidate.id, title: candidate.title, layout: candidate.layout, seats: candidate.seats, pieces: candidate.pieces,
      area: roomDesignSummary(candidate.design).area,
    })),
    activeId,
    choose: room.choose,
  }), [activeId, room.choose, room.rooms]);
  if (!room.editable) return null;
  return <RoomDesignerRail design={room.design} change={room.change} applyPreset={room.applyPreset} title={room.active?.title}
    rooms={rooms} selection={selection} palette={palette} labels={labels} ports={ports} />;
}
