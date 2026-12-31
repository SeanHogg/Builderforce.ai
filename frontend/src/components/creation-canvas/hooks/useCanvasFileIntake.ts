/** Files and host captures arriving on the board — dropped, pasted, attached or captured. */
import { useCallback, useEffect } from 'react';
import { TEAMMATE_JOIN_EVENT, type TeammatePayload } from '@/lib/team/teammate';
import { type CanvasHostCapture, canvasSurface } from '@/lib/canvasHost';
import { holdImport } from '@/lib/canvasImportReceipt';
import type { CreationNodeData, CreationObjectKind } from '../types';
import { IMPORT_COLUMN_GAP, MAX_DROPPED_FILES, nextPaint } from '../canvasFileDrop';
import { newNode } from '../canvasNodeHelpers';
import { showAddedCanvasCards } from '../frameCanvasCards';
import { clearPhaseWhenGivenUp, setImportPhase } from '../importActivity';
import { useBoardClosedSignal } from './useBoardClosedSignal';
import { useCanvasCardImport } from './useCanvasCardImport';
import { useCanvasImportTranslation } from './useCanvasImportTranslation';
import type { AttachmentBytesStrategy, CanvasMediaSink } from '@/domains/canvas/application/ImportCanvasFile';
import { trackActivity } from '@/lib/activity/tracker';
import { useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasNoticeWriters, useCanvasPromptSlice, useCanvasSelection } from '../canvasBoardSlices';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useCanvasHost } from '../canvasHostContext';

/** The board, the session, the host and the translators are read from context; what is carried is the results of sibling hooks. */
export function useCanvasFileIntake({ addAtCenter, attachmentBytesStrategy, mediaSink, openBrainDock, seatTeammate }: {
  addAtCenter: (kind: CreationObjectKind, data?: Partial<CreationNodeData>, size?: { width: number; height: number; }) => void;
  attachmentBytesStrategy: AttachmentBytesStrategy;
  /** Where dropped and pasted bytes go (`boardMediaSink`): this device's blob store, never the board as a data URL. */
  mediaSink: CanvasMediaSink;
  openBrainDock: () => void;
  seatTeammate: (teammate: TeammatePayload, point?: { x: number; y: number; }) => void;
}) {
  const { stageActive } = useCanvasHost();
  const { importLabel, t } = useCanvasI18nSlice();
  const { setPrompt } = useCanvasPromptSlice();
  const { setNodes } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { flowRef, placeAppendedRef } = useCanvasFlowRefs();
  const { sessionId, canEdit } = useCanvasSessionFacts();
  const closedSignal = useBoardClosedSignal(sessionId);
  // The "Translate to <locale>" offer for each imported document (PRD 42 · E2).
  const importTranslation = useCanvasImportTranslation(setNodes, placeAppendedRef);
  const importCard = useCanvasCardImport({ attachmentBytesStrategy, mediaSink, onImported: importTranslation.offerFor });
  // The keyboard half of §3.3. Only the board actually on the stage answers —
  // hidden cached boards hear the same event and must not quietly seat someone
  // on a canvas nobody is looking at.
  useEffect(() => {
    if (!stageActive) return undefined;
    const onJoin = (event: Event) => {
      const detail = (event as CustomEvent<TeammatePayload>).detail;
      if (detail) seatTeammate(detail);
    };
    window.addEventListener(TEAMMATE_JOIN_EVENT, onJoin);
    return () => window.removeEventListener(TEAMMATE_JOIN_EVENT, onJoin);
  }, [seatTeammate, stageActive]);

  /** Place an object the EDITOR captured (active file, selection, problems, …). */
  const addHostCapture = useCallback((capture: CanvasHostCapture) => {
    addAtCenter(capture.kind, { title: capture.title, ...capture.content } as Partial<CreationNodeData>);
  }, [addAtCenter]);

  /**
   * Files arriving from anywhere — dropped from the desktop, attached in the
   * composer — become the objects they actually are: a Word file opens as a
   * document with pages, a workbook as a sheet per tab, a deck as slides, a
   * data export as a queryable Dataset. The board is the creative starting
   * space, so the drop also puts the first question in the composer and opens
   * Brain: a file that lands here starts a conversation, it does not just sit
   * there as an icon.
   */
  const addFilesToCanvas = useCallback(async (files: File[], origin?: { x: number; y: number }, source = 'canvas_drop') => {
    if (!canEdit) { setNotice(t('roleCannotEdit')); return; }
    if (!files.length) return;
    const start = origin ?? flowRef.current?.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 }) ?? { x: 500, y: 300 };
    const accepted = files.slice(0, MAX_DROPPED_FILES);

    /**
     * Every dropped file gets a card BEFORE anything is read.
     *
     * The readers are synchronous CPU wearing an async signature, so a 40MB PDF
     * seizes the main thread for seconds. Creating the nodes only after the parse
     * meant the drop overlay vanished on release and the canvas then showed
     * nothing at all until the last of twelve files finished — indistinguishable
     * from a drop that failed. The card is the receipt.
     */
    const stubs = accepted.map((file, index) => {
      const node = newNode('file', { x: start.x + index * IMPORT_COLUMN_GAP, y: start.y });
      node.data = {
        ...node.data,
        title: file.name,
        fileName: file.name,
        fileSize: file.size,
        status: importLabel('statusImporting'),
        // What an interrupted import needs to run again (the bytes are kept beside the card, `holdImport`) or to be told apart from a running one.
        ...(file.type ? { mimeType: file.type } : {}),
        importPending: true,
        importStartedAt: new Date().toISOString(),
      } as CreationNodeData;
      setImportPhase(node.id, 'reading');
      return node;
    });
    setNodes((current) => [...current, ...placeAppendedRef.current(current, stubs)]);
    // Started at once and awaited by nothing: neither the card nor the read waits for the bytes to be kept.
    // Every file at once, not when its turn comes: closing the board gives up the ones not yet read as well.
    const closed = closedSignal();
    const holds = accepted.map((file, index) => {
      const { id } = stubs[index]!;
      const hold = holdImport(id, file, closed);
      clearPhaseWhenGivenUp(id, hold.givenUp);
      return hold;
    });
    setSelectedId(stubs[0]!.id);
    setSelectedIds(stubs.map((node) => node.id));
    showAddedCanvasCards(flowRef, stubs.map((node) => node.id));
    openBrainDock();
    await nextPaint();

    const notices: string[] = [];
    const objectKinds: string[] = [];
    let suggestion = '';
    for (const [index, file] of accepted.entries()) {
      const hold = holds[index]!;
      const imported = await importCard(file, stubs[index]!, hold.givenUp);
      hold.ended();
      objectKinds.push(...imported.objectKinds);
      notices.push(...imported.notices);
      if (!suggestion) suggestion = imported.suggestedPrompt;
    }
    // Nothing was imported here and nobody is left to tell: the board does both when it is next opened.
    if (!objectKinds.length && holds.every((hold) => hold.givenUp.aborted)) return;
    if (files.length > MAX_DROPPED_FILES) notices.push(importLabel('tooManyFiles', { limit: MAX_DROPPED_FILES }));
    setNotice(notices.join(' · '));
    // Never overwrite something the person is part-way through typing.
    if (suggestion) setPrompt((current) => current.trim() ? current : suggestion);
    trackActivity('creation_object_added', { sessionId, metadata: { clientSurface: canvasSurface(), objectKinds, source } });
  }, [canEdit, closedSignal, flowRef, importCard, importLabel, openBrainDock, placeAppendedRef, sessionId, setNodes, setNotice, setPrompt, setSelectedId, setSelectedIds, t]);

  const attachCanvasArtifact = useCallback(
    (file: File) => addFilesToCanvas([file], undefined, 'composer_attachment'),
    [addFilesToCanvas],
  );
  return { addFilesToCanvas, attachCanvasArtifact, addHostCapture, importCard, importTranslation };
}
