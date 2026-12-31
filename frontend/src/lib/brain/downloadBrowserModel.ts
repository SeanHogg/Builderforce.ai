/**
 * Download ONE named model into THIS page's on-device store - the web's path for the chat banner's
 * "Download {model}" (`adapter_base_missing` / `model_not_downloaded`). It is the same store transfer
 * the composer's Agents tab drives (`browserLocalModelStore.download`), so the row shows its progress there.
 * A ref the page's catalog does not know (`unknown_model`) or an engine that is unavailable rejects; that is
 * reported through `recordedFailure` with the ref, never swallowed, and answered as `false` so the caller
 * can tell the person (the banner that offered the download is already gone).
 */
import { recordedFailure } from '@/lib/reportError';
import { browserLocalModelStore } from './localModelStore';

/** True when the model is now in the page's store; false when the download failed (already reported). */
export async function downloadBrowserModel(
  ref: string,
  store: Pick<typeof browserLocalModelStore, 'download'> = browserLocalModelStore,
): Promise<boolean> {
  try {
    await store.download(ref);
    return true;
  } catch (error) {
    recordedFailure(`Downloading the local model ${ref}`, undefined)(error);
    return false;
  }
}
