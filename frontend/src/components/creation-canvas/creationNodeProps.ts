import type { CanvasExportAction } from '@/lib/canvasExports';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import type { CanvasNodePanelId } from '@/lib/canvasNodeAffordances';
import type { CreationNodeData } from './types';

/** The props a card is drawn with: the object, plus the board's callbacks. Each callback is absent where it would do nothing (read-only, lock-blocked). */
export type CreationNodeProps = {
  id: string;
  data: CreationNodeData;
  selected?: boolean;
  canRun?: boolean;
  onRun?: (nodeId: string) => void;
  onOpenDetails?: (nodeId: string, focus?: 'knowledge' | 'test' | 'evaluation' | 'delivery') => void;
  onOpenBuiltinAgent?: (nodeId: string, intent: 'execute' | 'diagnostics') => void;
  /** Direct edits made on the card itself — a spreadsheet cell, a renamed
   * column, a rewritten paragraph — written back through the same path the
   * inspector uses. Absent when the board is read-only or lock-blocked, so an
   * editing control is never rendered where it would do nothing. */
  onEditData?: (nodeId: string, patch: Partial<CreationNodeData>) => void;
  /** Take the object away as a file, from the card that holds it. */
  onExport?: (nodeId: string, action: CanvasExportAction) => void;
  /**
   * Take the object OFF the board, from the card itself.
   *
   * Until this existed, removal was reachable only by selecting an object and pressing
   * Delete — nothing on the board said a card could be removed at all. Absent on a
   * read-only or lock-blocked board, which is what makes the trash absent there rather
   * than present and silently inert. See `CanvasNodeDeleteButton`.
   */
  onDeleteNode?: (nodeId: string) => void;
  /**
   * Open one of the card's own panels BESIDE it. The anchor is a screen rect, not a
   * board coordinate: the panel is a fixed overlay, so it never has to be re-projected
   * through the viewport transform and it lands where the badge is regardless of zoom.
   */
  onOpenPanel?: (nodeId: string, panel: CanvasNodePanelId, anchor: DOMRect) => void;
  /** The `+`: choose what comes after this object, connected to it. */
  onInsertFrom?: (nodeId: string, anchor: DOMRect) => void;
  /** "Open this at full size" — reachable from the card's own header, not only from
   *  the object panel's. `CanvasObjectSurfaceButton` decides for itself whether this
   *  kind even has a surface, so a note or a task simply draws nothing here. */
  onOpenSurface?: (nodeId: string, surface: CanvasSurfaceId) => void;
  /** Put the reader in front of ANOTHER object — a drill-through, where a card
   *  can name the object it was derived from (a map marker → its source dataset).
   *  Selecting, clearing the inspector and flying the viewport are one call, so a
   *  card never spells out three of the four and forget the fourth. */
  onRevealObject?: (nodeId: string) => void;
  /**
   * A deal dragged into another stage on a pipeline card.
   *
   * Deliberately NOT `onEditData`: this does not patch the card, it moves the DEAL
   * and redraws the card from the same response — which is the whole mechanism
   * FO-F1 put in place of the mirroring instruction. Absent on a read-only board or
   * on one with no workspace behind it, which is what makes every card
   * non-draggable there rather than draggable-and-silently-inert.
   */
  onMoveDeal?: (nodeId: string, dealId: number, stage: string) => void;
  /**
   * Show ONE frame's section on its own — a canvas within a canvas.
   *
   * Deliberately not `onOpenSurface`: a surface is a different READING of the whole
   * board (a calendar, an app, a 3D space), and this is the same reading of less of
   * it. It is what replaced the modal workflow editor, which was a second canvas
   * over a board that already was one.
   */
  onOpenFrame?: (nodeId: string) => void;
};

/** What the board lets a person do on any object: the same callbacks for its card and for its tools in the World's panel. */
export type CardHandlers = Omit<CreationNodeProps, 'id' | 'data' | 'selected'>;
