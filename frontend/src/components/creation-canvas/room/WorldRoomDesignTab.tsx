import { useCallback, useMemo, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { RoomDesignerRail, roomDesignerLabelsFrom, type RoomDesignerLabels, type RoomDesignerPorts } from '@builderforce/knowledge-graph-view/room-designer';
import { roomDesignSummary } from '@builderforce/creation-canvas-contract';
import { useRoomPalette } from '@builderforce/stage3d/palette';
import { readCanvasMediaBytes, uploadCanvasFile } from '@/lib/canvasMediaStore';
import { downloadBlob, downloadJson } from '@/lib/download';
import { useTheme } from '@/lib/useTheme';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasBoardBridge } from '../canvasBoardBridge';
import type { RoomBindingSource } from '@/lib/sessionAgents/roomBindingLists';
import { useRoomDesign } from './useRoomDesign';
import { useRoomPieceSelection, useRoomSurroundings } from './roomPieceSelection';

type Translate = ReturnType<typeof useTranslations>;

const MODEL_MIME = 'model/gltf-binary';

/** The ONE rail's words from the web catalog (`creationCanvas.surface.room.design`), key for key. The rail fills a word with a gap itself. */
function webRoomDesignerLabels(t: Translate): RoomDesignerLabels {
  return roomDesignerLabelsFrom((key, english) => (english.includes('{') ? String(t.raw(key)) : t(key)), 'design', (counts) => t('design.summary', counts));
}

/** The people, agents, meetings and sessions a piece can belong to, as the board has them when they are asked for. */
function useRoomBindings(): NonNullable<RoomDesignerPorts['bindings']> {
  const board = useCanvasBoardBridge();
  const source = useRef<RoomBindingSource>({ sessionId: null, manifestAgents: [] });
  source.current = {
    sessionId: board?.persistence === 'server' ? board.sessionId : null,
    manifestAgents: board?.agentNodes?.map((node) => node.data.manifestAgent) ?? [],
  };
  return useCallback(async () => (await import('@/lib/sessionAgents/roomBindingLists')).loadRoomBindingLists(source.current), []);
}

/**
 * The World's Room design tab on the web canvas (agent-world.md §5.1, P6.1): the ONE Room designer
 * (`@builderforce/knowledge-graph-view/room-designer`, the same rail the VS Code World shows), no second 3D scene. The World
 * already draws the room and moves its furniture through the same `room.change`; `BoardAgentWorld`'s `BoardWorldRoomProvider` hands
 * this tab that ONE reading, the ONE picked piece and what stands around the office. This file is only the web's half of the
 * contract: the catalog's words, and the canvas's storage, browser download and publish panel as the rail's ports. A read-only
 * viewer sees nothing here (the World's room stays read-only for them too).
 */
export function WorldRoomDesignTab() {
  const { theme } = useTheme();
  const palette = useRoomPalette(theme === 'light' ? 'light' : 'dark');
  const room = useRoomDesign();
  const selection = useRoomPieceSelection();
  const surroundings = useRoomSurroundings();
  const bindings = useRoomBindings();
  const { canEdit } = useCanvasSessionFacts();
  const { openPublishPanel } = useCanvasActionGroup('publishing');
  const t = useTranslations('creationCanvas.surface.room');
  const labels = useMemo(() => webRoomDesignerLabels(t), [t]);
  const activeId = room.active?.id ?? null;
  const ports = useMemo<RoomDesignerPorts>(() => ({
    upload: async (file) => (await uploadCanvasFile(file))?.url ?? null,
    download: (design, fileName) => downloadJson(design, fileName),
    // The very reader the World's room has (`boardWorldRoom.tsx`), so a model shown there is not read a second time here.
    readModel: readCanvasMediaBytes,
    saveFile: (data, fileName) => downloadBlob(new Blob([data], { type: MODEL_MIME }), fileName),
    bindings,
    // A designed room goes on sale through the same publish panel as any card, for a viewer who may edit the board.
    ...(canEdit && activeId ? { sell: () => openPublishPanel(activeId) } : {}),
  }), [activeId, bindings, canEdit, openPublishPanel]);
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
    rooms={rooms} selection={selection} surroundings={surroundings} palette={palette} labels={labels} ports={ports} />;
}
