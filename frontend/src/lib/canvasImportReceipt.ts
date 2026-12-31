/**
 * The import receipts (`importReceipts`) over the page's Studio runtime: what the canvas calls when a file is
 * dropped, when a board with an interrupted import is shown, and when leftovers may go.
 */

import {
  claimImport, forgetImportResumes, keepImportBytes, openInterruptedImport, releaseWhenSaved, sweepImportReceipts, type ImportClaim, type ImportStores,
} from '@/domains/canvas/infrastructure/localFirst/importReceipts';
import { reportLocalFirstFailure } from '@/lib/localFirst/reportLocalFirstFailure';
import { getStudioRuntime } from '@/lib/localFirst/studioRuntime';

/**
 * One running import's hold on its card. It belongs to the board that started it: when that board closes, the
 * import is GIVEN UP, so the board can finish it when it is next opened. Only an import whose bytes this device
 * kept is; any other could not run again, so it goes on and its result is saved to the closed board.
 */
export interface ImportHold {
  /** Aborts when the import is given up. The card is free by then: a run that sees this must not touch it any more. */
  givenUp: AbortSignal;
  /** To be called once the import has ended, whether the file was read or not. */
  ended(): void;
}

interface Held {
  stores: ImportStores;
  claim: ImportClaim;
  /** This device has the bytes. */
  kept: boolean;
}

/** `holding` never rejects; `undefined`: nobody could hold the card, so its import simply runs to its end. */
function importHold(holding: Promise<Held | undefined>, closed: AbortSignal): ImportHold {
  const givenUp = new AbortController();
  const giveUp = async (): Promise<void> => {
    const held = await holding;
    if (!held?.kept) return;
    await forgetImportResumes(held.stores.store, held.claim.cardId)
      .catch((error: unknown) => reportLocalFirstFailure('canvasImportReceipt.giveUp', error));
    // Together, the claim first: whoever hears of it finds the card free.
    held.claim.release();
    givenUp.abort();
  };
  const onClosed = (): void => { void giveUp(); };
  if (closed.aborted) onClosed();
  else closed.addEventListener('abort', onClosed, { once: true });
  const end = async (): Promise<void> => {
    const held = await holding;
    if (!held || givenUp.signal.aborted) return;
    const settled = await releaseWhenSaved(held.stores, held.claim, reportLocalFirstFailure, closed);
    if (settled) closed.removeEventListener('abort', onClosed);
  };
  return { givenUp: givenUp.signal, ended: () => { void end(); } };
}

async function holdBytes(cardId: string, file: File): Promise<Held | undefined> {
  // The claim first: a tab that finds the bytes must also find that they are being read.
  const claim = await claimImport(cardId);
  if (!claim) return undefined;
  try {
    const stores = await getStudioRuntime();
    if (stores) {
      const kept = await keepImportBytes(stores.blobs, cardId, file).catch((error: unknown) => {
        reportLocalFirstFailure('canvasImportReceipt.keep', error);
        return false;
      });
      return { stores, claim, kept };
    }
  } catch (error) {
    reportLocalFirstFailure('canvasImportReceipt.runtime', error);
  }
  claim.release();
  return undefined;
}

/**
 * Hold a dropped file for its card, in the background: the claim on its import, then its bytes. Nothing waits
 * on it and no refusal reaches the import; one is reported, and that file simply cannot resume. `closed` aborts
 * when the board it was dropped on goes away.
 */
export function holdImport(cardId: string, file: File, closed: AbortSignal): ImportHold {
  return importHold(holdBytes(cardId, file).catch((error: unknown) => {
    reportLocalFirstFailure('canvasImportReceipt.claim', error);
    return undefined;
  }), closed);
}

export type HeldImport = { kind: 'file'; file: File; hold: ImportHold } | { kind: 'busy' } | { kind: 'unavailable' };

/** The file of a pending card, when this device kept it and nobody is importing it. `closed` as in {@link holdImport}. */
export async function resumableImport(card: { id: string; fileName: string; mimeType: string }, closed: AbortSignal): Promise<HeldImport> {
  const stores: ImportStores | undefined = await getStudioRuntime();
  if (!stores) return { kind: 'unavailable' };
  const opened = await openInterruptedImport(stores, card);
  if (opened.kind !== 'file') return opened;
  return { kind: 'file', file: opened.file, hold: importHold(Promise.resolve({ stores, claim: opened.claim, kept: true }), closed) };
}

/** Clear the receipts nothing will resume. */
export async function clearLeftoverImports(): Promise<void> {
  const stores = await getStudioRuntime();
  if (stores) await sweepImportReceipts(stores);
}
