import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { FolderOffice, FolderOfficeChoice, HostOffice, WorldNotice, WorldNoticeAction } from '@builderforce/knowledge-graph-view';
import type { CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { readOfficeFile } from '@/lib/canvas/folderOffices';
import { chosenAfter, roomObjectFields } from '@/lib/canvas/roomDesigns';
import { recordedFailure } from '@/lib/reportError';
import { useCanvasBoardBridge } from '../canvasBoardBridge';
import { useLatestRef } from '../hooks/useLatestRef';
import { useRoomDesign } from '../room/useRoomDesign';
import { useBoardProblemWriters } from '../worldBoard/boardProblems';

/**
 * THE OFFICE AN EARLIER VERSION KEPT IN THE OPENED FOLDER, offered to the session. The session's room object is the one office; nothing
 * of the folder's is added to it unless the person presses the button that says so, and the file is only ever read.
 *
 * Each press adds a new object, so an office that was added and removed before can be added again without touching the old one. The
 * question is settled for the folder, not for the session: by "Not now", or once a saved board holds what was added.
 */
export interface FolderOfficeNotices {
  /** Over the World, until the person decides. */
  world: WorldNotice | null;
  /** In the Room design tab, as long as there is something to add or to know. */
  tab: WorldNotice | null;
}

interface Usable { kind: FolderOfficeChoice['kind']; design: CanvasRoomDesign; text: string; dropped: number }

const ID = 'folder-office';
const ADD = { office: 'addOffice', withEdits: 'addWithEdits', before: 'addBefore' } as const satisfies Record<FolderOfficeChoice['kind'], string>;
const NAME = { office: 'nameOffice', withEdits: 'nameWithEdits', before: 'nameBefore' } as const satisfies Record<FolderOfficeChoice['kind'], string>;

export function useFolderOffice({ readFolder, settleFolder }: HostOffice): FolderOfficeNotices {
  const t = useTranslations('creationCanvas.surface.room.folderOffice');
  const board = useCanvasBoardBridge();
  const { rooms, active } = useRoomDesign();
  const { whenSaved } = useBoardProblemWriters();
  // Before the whole board is there, neither who may change it nor which offices it has is known.
  const ready = board?.settled === true;
  const edits = board?.settled ? board.edits : null;
  const mayAdd = edits !== null;
  const latestEdits = useLatestRef(edits);
  const session = board?.title.trim() ?? '';

  const [folder, setFolder] = useState<FolderOffice | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [decided, setDecided] = useState(false);
  const [dropped, setDropped] = useState(0);
  const addedHere = useRef(false);

  useEffect(() => {
    if (!ready) return undefined;
    let current = true;
    setFailed(null);
    readFolder().then((found) => { if (current) setFolder(found); }).catch((error: unknown) => {
      recordedFailure('Reading the office kept in the opened folder', undefined)(error);
      if (current) setFailed(error instanceof Error ? error.message : String(error));
    });
    return () => { current = false; };
  }, [attempt, readFolder, ready]);

  const settle = useCallback(() => {
    settleFolder().catch(recordedFailure('Noting that the folder\'s office was dealt with', undefined));
  }, [settleFolder]);

  const { usable, lines } = useMemo(() => {
    const usable: Usable[] = [];
    const lines = (folder?.unread ?? []).map(({ file, reason }) => t('unread', { file, reason }));
    for (const { kind, design: content } of folder?.choices ?? []) {
      const read = readOfficeFile(content);
      if ('refused' in read) lines.push(t('unread', { file: t(NAME[kind]), reason: t(read.refused) }));
      else usable.push({ kind, ...read, text: JSON.stringify(read.design) });
    }
    return { usable, lines };
  }, [folder, t]);

  const onBoard = useMemo(() => new Set(usable.length ? rooms.map(({ design }) => JSON.stringify(design)) : []), [rooms, usable]);
  const offered = useMemo(() => usable.filter(({ text }) => !onBoard.has(text)), [onBoard, usable]);

  // Nothing is left to decide: the board was read with the office on it, or no file can be read at all (said once, here).
  const nothingToDecide = mayAdd && folder !== null && !folder.settled && !addedHere.current && offered.length === 0 && (usable.length > 0 || lines.length > 0);
  useEffect(() => { if (nothingToDecide) settle(); }, [nothingToDecide, settle]);

  const add = useCallback((choice: Usable) => {
    const writer = latestEdits.current;
    if (!writer) return;
    addedHere.current = true;
    setDecided(true);
    setDropped(choice.dropped);
    // Without a title it is called what its layout is called, in the language of whoever looks.
    whenSaved(writer.add('room', roomObjectFields('', choice.design, chosenAfter(active))), settle);
  }, [active, latestEdits, settle, whenSaved]);

  return useMemo(() => {
    const action = (id: string, label: string, run: () => void): WorldNoticeAction => ({ id, label, run });
    const retry = action('retry', t('retry'), () => { setDecided(false); setAttempt((was) => was + 1); });
    const dismiss = action('dismiss', t('dismiss'), () => setDecided(true));
    const shown = (notice: WorldNotice, leave: WorldNoticeAction): FolderOfficeNotices => ({
      // Decided before, in any session: it waits in the tab. Somebody who just asked again is answered where they look.
      world: decided || (folder?.settled && attempt === 0) ? null : { ...notice, actions: [...notice.actions, leave] },
      tab: notice,
    });
    if (dropped > 0) {
      const told: WorldNotice = { id: ID, tone: 'info', text: t('dropped', { count: dropped }), actions: [action('dismiss', t('dismiss'), () => setDropped(0))] };
      return { world: told, tab: null };
    }
    if (!ready) return { world: null, tab: null };
    if (!mayAdd) return offered.length ? { world: shown({ id: ID, tone: 'info', text: t('viewer'), actions: [] }, dismiss).world, tab: null } : { world: null, tab: null };
    if (failed !== null) return shown({ id: ID, tone: 'problem', text: t('failed'), lines: [failed], actions: [retry] }, dismiss);
    if (offered.length) return shown({
      id: ID, tone: 'info', text: t('offer'), lines,
      actions: offered.map((choice) => action(`add-${choice.kind}`, t(ADD[choice.kind], { session: session || t('thisSession') }), () => add(choice))),
    }, action('not-now', t('notNow'), () => { setDecided(true); settle(); }));
    if (lines.length) return shown({ id: ID, tone: 'problem', text: t('broken'), lines, actions: [retry] }, dismiss);
    return { world: null, tab: null };
  }, [add, attempt, decided, dropped, failed, folder, lines, mayAdd, offered, ready, session, settle, t]);
}
