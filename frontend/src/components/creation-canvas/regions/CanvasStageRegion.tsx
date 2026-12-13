import type { ReactNode } from 'react';
import { BoardViewControls } from '../chrome/BoardViewControls';
import { CanvasDrawingToolbar } from '../stage/CanvasDrawingToolbar';
import { CanvasPresentBar } from '../stage/CanvasPresentBar';
import { CanvasSelectionToolbar } from '../stage/CanvasSelectionToolbar';
import { CanvasFrameFocusBar, CanvasIntakeNotices, CanvasLargeSessionNotice, CanvasLoadingSkeleton } from '../stage/CanvasBoardNotices';
import { CanvasBoardFlow } from '../stage/CanvasBoardFlow';
import { CanvasBoardStage } from '../stage/CanvasBoardStage';
import { CanvasSurfaceStage } from '../stage/CanvasSurfaceStage';
import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';
import { useCanvasActions } from '../canvasActionsContext';
import { useCanvasChat } from '../canvasChatContext';
import { useCanvasSessionState } from '../chrome/canvasSessionContext';
import { CanvasObjectPanelRegion } from './CanvasObjectPanelRegion';

/**
 * The stage: the board (React Flow, rendered unconditionally so the viewport, the selection and every node's state survive a trip
 * through another surface and back), the tools that float over it, the object panel and the runtime that takes the centre. It
 * places `children` — the panels, the Brain and the composer — over the board, inside the stage, and decides nothing about them.
 */
export function CanvasStageRegion({ children }: { children?: ReactNode }) {
  const { nodes, onEdgesChange, flowRef, flowWrapRef } = useCanvasBoard();
  const {
    minimapOpen, setMinimapOpen, surface, surfaceDef, phoneViewport, objectPickerOpen, setObjectPicker, setNodePanel, openObjectPicker, presentMode, setPresentMode, drawing,
    setDrawing, drawingMode, frameFocus, pendingViewportRef,
  } = useCanvasBoardState();
  const { presentStep, brainDock } = useCanvasSessionState();
  const { cardsEditable, liveMembers, presenceSelfId, effectiveSelectedIds, loadingSession } = useCanvasRuntime();
  const { editing, interaction, intake, view, brain } = useCanvasActions();
  const { brainDockDrawn } = useCanvasChat();
  return (
    <CanvasBoardStage
      boardRef={flowWrapRef} brainSide={brain.brainDockReserved > 0 ? brainDock.side : 'none'} brainOpen={brainDockDrawn} surface={surface} drawingMode={drawingMode}
      onPointerDown={interaction.onCanvasPointerDown} onPointerMove={interaction.onCanvasPointerMove} onPointerUp={interaction.onCanvasPointerUp} onPointerCancel={interaction.onCanvasPointerCancel}
      onPointerLeave={interaction.onCanvasPointerLeave} onDragEnter={interaction.onCanvasDragEnter} onDragLeave={interaction.onCanvasDragLeave} onDrop={interaction.onDrop}
    >
      {!phoneViewport && surface === 'graph' && <BoardViewControls addOpen={objectPickerOpen} canAdd={cardsEditable} setObjectPicker={setObjectPicker} setNodePanel={setNodePanel} onFit={view.fitViewAction} />}
      <CanvasIntakeNotices dragging={interaction.fileDragging} importTranslation={intake.importTranslation} />
      <CanvasDrawingToolbar drawing={drawing} setDrawing={setDrawing} />
      <CanvasPresentBar presentMode={presentMode} steps={editing.presentationSteps} step={presentStep} onMove={editing.movePresentation} setPresentMode={setPresentMode} />
      <CanvasSelectionToolbar
        presentMode={presentMode} objectsOnScreen={view.objectsOnScreen} selectedIds={effectiveSelectedIds} nodes={nodes} onFocus={editing.focusSelection} onDuplicate={editing.duplicateSelection}
        onAlign={editing.alignSelection} onFrame={editing.frameSelection} onTogglePlacementLock={editing.togglePlacementLock} onToggleHidden={editing.toggleHidden} onDelete={editing.deleteSelection}
      />
      <CanvasFrameFocusBar frameFocus={frameFocus} nodes={nodes} memberIdsOf={view.framedBoard.memberIdsOf} onExit={editing.exitFrame} />
      <CanvasLoadingSkeleton loading={loadingSession} />
      <CanvasLargeSessionNotice objectsOnScreen={view.objectsOnScreen} count={nodes.length} onFrame={openObjectPicker} />
      <CanvasBoardFlow
        brainSurface={brain.brainSurface} nodes={view.boardFlowNodes} edges={view.framedBoard.edges} nodeTypes={view.canvasNodeTypes} onNodesChange={interaction.onCanvasNodesChange} onEdgesChange={onEdgesChange}
        onConnect={interaction.onConnect} connectionProps={interaction.connectionProps} onNodeClick={interaction.onNodeClick} onSelectionChange={interaction.onSelectionChange} onPaneClick={interaction.clearSelection}
        onMoveEnd={interaction.onViewportChange} interactionProps={interaction.interactionProps} flowRef={flowRef} pendingViewportRef={pendingViewportRef} drawingMode={drawingMode}
        liveMembers={liveMembers} presenceSelfId={presenceSelfId} minimapOpen={minimapOpen} setMinimapOpen={setMinimapOpen} onCleanLayout={view.cleanLayout} threeDActive={!surfaceDef.showsBoard}
      />
      <CanvasObjectPanelRegion />
      <CanvasSurfaceStage />
      {children}
    </CanvasBoardStage>
  );
}
