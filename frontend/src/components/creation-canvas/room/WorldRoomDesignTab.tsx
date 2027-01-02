import { useCallback, useMemo, useRef } from 'react';
import { RoomDesignTab, UploadNeedsAccount, type WorldRoomPorts } from '@builderforce/knowledge-graph-view/room-designer';
import { roomDesignSummary } from '@builderforce/creation-canvas-contract';
import { isOwnMedia } from '@/lib/canvas/folderOffices';
import { readCanvasMediaBytes, uploadCanvasFile } from '@/lib/canvasMediaStore';
import { downloadBlob, downloadJson } from '@/lib/download';
import { useAgentWorldCopy } from '@/lib/knowledge/useAgentWorldCopy';
import { useSessionName } from '@/lib/useSessionName';
import { useTheme } from '@/lib/useTheme';
import { useViewerSession } from '@/lib/viewerSession';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { serverSessionOf, useCanvasBoardBridge } from '../canvasBoardBridge';
import { useLatestRef } from '../hooks/useLatestRef';
import { useHostWorldNow, useHostWorldPorts } from '../hostWorld/hostWorldContext';
import { withHostAgents } from '../hostWorld/withHostAgents';
import type { RoomBindingSource } from '@/lib/sessionAgents/roomBindingLists';
import { useRoomDesign } from './useRoomDesign';
import { useRoomPieceSelection, useRoomSurroundings } from './roomPieceSelection';
import { useWebRoomLabels } from './useWebRoomLabels';

const MODEL_MIME = 'model/gltf-binary';
const NO_AGENTS: readonly never[] = [];

/** The people, agents, meetings and sessions a piece can belong to, as the board has them when they are asked for. */
function useRoomBindings(): WorldRoomPorts['bindings'] {
  const board = useCanvasBoardBridge();
  const sessionName = useSessionName();
  const source = useRef<RoomBindingSource>({ sessionId: null, manifestAgents: [], sessionName });
  source.current = {
    sessionName,
    sessionId: serverSessionOf(board),
    manifestAgents: board?.agentNodes?.map((node) => node.data.manifestAgent) ?? [],
  };
  // A host that draws the World has agents of its own in it.
  const office = useHostWorldPorts()?.office;
  const hostAgents = useLatestRef(useHostWorldNow()?.world.agents ?? NO_AGENTS);
  // The lists are the workspace's. Without one there is nothing to ask for, which is no failure.
  const { hasTenant } = useViewerSession();
  return useCallback(async () => {
    const lists = hasTenant ? await (await import('@/lib/sessionAgents/roomBindingLists')).loadRoomBindingLists(source.current) : { choices: {}, incomplete: false };
    return office ? withHostAgents(lists, hostAgents.current, office.keepsAPlace) : lists;
  }, [hasTenant, hostAgents, office]);
}

/**
 * The World's Room design tab on the web canvas (agent-world.md §5.1, P6.1): the ONE tab
 * (`RoomDesignTab`, `@builderforce/knowledge-graph-view/room-designer`), no second 3D scene. The World
 * already draws the room and moves its furniture through the same `room.change`; `BoardAgentWorld`'s `BoardWorldRoomProvider` hands
 * this tab that ONE reading, the ONE picked piece and what stands around the office. This file is only the web's half of the
 * contract: the catalog's words, and the canvas's storage, browser download and publish panel as the rail's ports. Where a host draws
 * the World (`HostWorldPorts.office`) it is this same tab: the host only lends its file dialogs and its agents. A read-only
 * viewer sees nothing here (the World's room stays read-only for them too).
 */
export function WorldRoomDesignTab() {
  const { theme } = useTheme();
  const room = useRoomDesign();
  const selection = useRoomPieceSelection();
  const around = useRoomSurroundings(), copy = useAgentWorldCopy();
  const surroundings = useMemo(() => around && { ...around, copy }, [around, copy]);
  const bindings = useRoomBindings();
  const hostFiles = useHostWorldPorts()?.office.files;
  const { canEdit } = useCanvasSessionFacts();
  const { openPublishPanel } = useCanvasActionGroup('publishing');
  const labels = useWebRoomLabels();
  const activeId = room.active?.id ?? null;
  const { hasTenant } = useViewerSession();
  const ports = useMemo<WorldRoomPorts>(() => ({
    upload: async (file) => {
      // A file a room shows is kept in the workspace, and a guest has none: said, and not tried.
      if (!hasTenant) throw new UploadNeedsAccount();
      return (await uploadCanvasFile(file))?.url ?? null;
    },
    download: (design, fileName) => downloadJson(design, fileName),
    // The very reader the World's room has (`boardWorldRoom.tsx`), so a model shown there is not read a second time here.
    readModel: readCanvasMediaBytes,
    isOwnMedia,
    saveFile: (data, fileName) => downloadBlob(new Blob([data], { type: MODEL_MIME }), fileName),
    bindings,
    // Where the page is in a host with file dialogs, files go through those.
    ...hostFiles,
    // A designed room goes on sale through the same publish panel as any card, for a viewer who may edit the board.
    ...(canEdit && activeId ? { sell: () => openPublishPanel(activeId) } : {}),
  }), [activeId, bindings, canEdit, hasTenant, hostFiles, openPublishPanel]);
  const rooms = useMemo(() => ({
    list: room.rooms.map((candidate) => ({
      id: candidate.id, title: candidate.title, layout: candidate.layout, seats: candidate.seats, pieces: candidate.pieces,
      area: roomDesignSummary(candidate.design).area,
    })),
    activeId,
    choose: room.choose,
    ...(room.open && { open: room.open }),
  }), [activeId, room.choose, room.open, room.rooms]);
  if (!room.editable) return null;
  return <RoomDesignTab design={room.design} change={room.change} applyPreset={room.applyPreset} title={room.active?.title}
    rooms={rooms} selection={selection} surroundings={surroundings} theme={theme === 'light' ? 'light' : 'dark'} labels={labels} ports={ports} />;
}
