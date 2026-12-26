/**
 * One export at a time per installation folder (`<picked folder>/tenant/<artifact id>`), across
 * every tab of this origin: the Web Locks API, which frees the lock of a closed or crashed tab by
 * itself. Where `navigator.locks` is missing, the same rule holds within this page only.
 *
 * Never waits: the holder may be hours into a download, so a second export is refused at once.
 *
 * The browser tells a page the picked folder's NAME, never its path, so the name is the key. Two
 * different folders of one name share a lock (a refusal that a retry resolves). One folder reached
 * under two names (a link, a mapped drive) does not, and neither does another browser or program:
 * `saveFolderEntries.ts` is what guards those.
 */
import { defaultLeaseLockManager, tryWebLock, type LeaseLockManager } from '@builderforce/local-first/indexed-db';

const heldInPage = new Set<string>();

/** The `navigator.locks` stand-in for a browser without it. */
const inPageLocks: LeaseLockManager = {
  async request(name, _options, callback) {
    if (heldInPage.has(name)) return callback(null);
    heldInPage.add(name);
    try {
      return await callback({ name });
    } finally {
      heldInPage.delete(name);
    }
  },
};

/** Frees the lock; settles once it is free. */
export type ReleaseInstallLock = () => Promise<void>;

/** Take the lock of `folderName`/tenant/`artifactId`, or undefined while another export holds it. */
export async function lockInstall(folderName: string, artifactId: string): Promise<ReleaseInstallLock | undefined> {
  const locks = defaultLeaseLockManager() ?? inPageLocks;
  // Lower case: two ids that differ only in case name one folder on Windows and macOS.
  const name = `builderforce:model-install:${folderName}/tenant/${artifactId.toLowerCase()}`;
  let request: Promise<unknown> | undefined;
  const release = await tryWebLock({ request: (...args) => (request = locks.request(...args)) }, name);
  return release && (async () => {
    release();
    await request;
  });
}
