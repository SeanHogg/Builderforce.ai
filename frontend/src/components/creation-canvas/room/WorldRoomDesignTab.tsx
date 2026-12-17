import { useRoomPalette } from '@builderforce/stage3d/palette';
import { useTheme } from '@/lib/useTheme';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { RoomDesignerRail } from './RoomDesignerRail';
import { useFurnitureDesigner } from './useFurnitureDesigner';
import { useRoomDesign } from './useRoomDesign';

/**
 * The World's Room design tab (agent-world.md §5.1, P6.1): the designer rail only, no second 3D scene. The World
 * already draws the room and moves its furniture through the same `room.change`, and `BoardAgentWorld`'s
 * `RoomDesignProvider` hands this tab that ONE reading. The rail is for viewers who may edit the board, so a
 * read-only viewer sees nothing here (the World's room stays read-only for them too).
 */
export function WorldRoomDesignTab() {
  const { theme } = useTheme();
  const palette = useRoomPalette(theme === 'light' ? 'light' : 'dark');
  const room = useRoomDesign();
  // The World's DesignGrips already handles R and Delete for the piece picked on stage.
  const designer = useFurnitureDesigner(room.design, room.change, room.editable, { listenForKeys: false });
  const { canEdit } = useCanvasSessionFacts();
  const { openPublishPanel } = useCanvasActionGroup('publishing');
  if (!room.editable) return null;
  // A designed room goes on sale through the same publish panel as any card.
  return <RoomDesignerRail room={room} designer={designer} palette={palette} {...(canEdit ? { onPublishRoom: openPublishPanel } : {})} />;
}
