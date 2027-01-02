/** Reading ONE file into the stub card that stands for it — the same for a fresh drop and for an import a reload interrupted. */
import { useCallback } from 'react';
import { formatBytes } from '@builderforce/format-bytes';
import { useTranslations as useIntl } from 'next-intl';
import { type AttachmentBytesStrategy, type CanvasMediaSink, type ImportedCanvasObject, importCanvasFile } from '@/domains/canvas/application/ImportCanvasFile';
import { mediaRefusalKey } from '@/domains/canvas/infrastructure/localFirst/blobStore';
import { importMediaId } from '@/domains/canvas/infrastructure/localFirst/importReceipts';
import { toolErrorMessage } from '@/lib/toolErrorMessage';
import type { CreationNodeData } from '../types';
import type { CreationFlowNode } from '../CreationNode';
import { IMPORT_ROW_GAP, nextPaint } from '../canvasFileDrop';
import { newNode } from '../canvasNodeHelpers';
import { setImportPhase } from '../importActivity';
import { useCanvasGraph, useCanvasI18nSlice } from '../canvasBoardSlices';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useModelFileJudge } from '../room/useModelFileJudge';

/** What an import has to say; who asked for it decides what to do with it (a resume suggests no prompt). */
export interface CardImportResult {
  objectKinds: string[];
  notices: string[];
  suggestedPrompt: string;
}

/** `givenUp`: this run no longer owns the card (`ImportHold`), so what it read is dropped and the card is left to the next one. */
export type ImportCard = (file: File, card: Pick<CreationFlowNode, 'id' | 'position'>, givenUp: AbortSignal) => Promise<CardImportResult>;

/** A stub is filled in ONCE: not when it was deleted while its file was read, nor after another run has filled it. */
const awaitsImport = (nodes: readonly CreationFlowNode[], cardId: string): boolean =>
  nodes.some((node) => node.id === cardId && node.data.importPending === true);

export function useCanvasCardImport({ attachmentBytesStrategy, mediaSink, onImported }: {
  attachmentBytesStrategy: AttachmentBytesStrategy;
  mediaSink: CanvasMediaSink;
  onImported: (nodeId: string, object: ImportedCanvasObject) => Promise<void>;
}): ImportCard {
  const { importLabel } = useCanvasI18nSlice();
  const { setNodes } = useCanvasGraph();
  const { journalRef } = useCanvasActionHistory();
  const mediaT = useIntl('canvasLibrary.media');
  const models = useModelFileJudge();

  return useCallback(async (file, card, givenUp) => {
    const result: CardImportResult = { objectKinds: [], notices: [], suggestedPrompt: '' };
    if (givenUp.aborted) return result;
    setImportPhase(card.id, 'reading');
    // Dropping four files and getting four cards is the moment a person stops
    // being able to explain what happened — so the journal records each one,
    // with the kind it BECAME. "guide.htm → attachment" is the single line that
    // explains why the agent could not read it.
    const importDone = journalRef.current.begin('user', 'file.import', `${file.name} · ${formatBytes(file.size)}`);
    const mediaWarnings = new Set<string>();
    const noteMediaFailure = (error: unknown): never => {
      const refusal = mediaRefusalKey(error);
      mediaWarnings.add(refusal ? mediaT(refusal) : importLabel('failed', { name: file.name }));
      throw error;
    };
    /** Store bytes under the id this card gives them, so a second run of this import reuses the first run's media. */
    const storeMedia = <R,>(media: File, store: (mediaId: string) => Promise<R>): Promise<R> =>
      importMediaId(card.id, media).then(store).catch(noteMediaFailure);
    try {
      const imported = await importCanvasFile(file, importLabel,
        (attachment) => storeMedia(attachment, (mediaId) => attachmentBytesStrategy(attachment, mediaId)),
        { mediaSink: (media, kind) => storeMedia(media, (mediaId) => mediaSink(media, kind, mediaId)), models, signal: givenUp });
      if (givenUp.aborted) {
        importDone({ ok: false, detail: 'board closed; the import runs again when it is opened' });
        return result;
      }
      const [first, ...rest] = imported.objects;
      if (!first) throw new Error('The file produced no object');
      importDone({ ok: true, detail: `→ ${imported.objects.map((object) => object.kind).join(', ')}` });
      // The stub BECOMES the artifact — same id, same position — so the card a
      // person is already looking at fills in rather than being replaced by a
      // second one somewhere else on the board.
      const resolved = newNode(first.kind, card.position);
      // A workbook yields one object per sheet; the extras stack under the
      // card that stood in for the file.
      const extras = rest.map((object, offset) => {
        const node = newNode(object.kind, { x: card.position.x, y: card.position.y + (offset + 1) * IMPORT_ROW_GAP });
        node.data = { ...node.data, ...object.data } as CreationNodeData;
        return node;
      });
      setNodes((current) => awaitsImport(current, card.id) ? [
        ...current.map((node) => node.id === card.id
          ? { ...node, data: { ...resolved.data, ...first.data, importPending: false } as CreationNodeData }
          : node),
        ...extras,
      ] : current);
      void onImported(card.id, first);
      result.objectKinds.push(...imported.objects.map((object) => object.kind));
      result.notices.push(imported.notice, ...mediaWarnings);
      result.suggestedPrompt = imported.suggestedPrompt;
    } catch (error) {
      importDone({ ok: false, detail: `unreadable — ${toolErrorMessage(error, 'import failed')}` });
      // A run that was given up says nothing about the file: the next one does.
      if (givenUp.aborted) return result;
      setNodes((current) => awaitsImport(current, card.id) ? current.map((node) => node.id === card.id
        ? { ...node, data: { ...node.data, status: importLabel('statusUnreadable'), importPending: false } as CreationNodeData }
        : node) : current);
      // A storage refusal says WHY (too large for the workspace, or this device is full); anything else is the generic failure.
      const refusal = mediaRefusalKey(error);
      result.notices.push(refusal ? mediaT(refusal) : importLabel('failed', { name: file.name }));
    }
    // Each file's result paints before the next one takes the thread back — and before the card may stop saying it is being read.
    await nextPaint();
    if (!givenUp.aborted) setImportPhase(card.id, 'ended');
    return result;
  }, [attachmentBytesStrategy, importLabel, journalRef, mediaSink, mediaT, models, onImported, setNodes]);
}
