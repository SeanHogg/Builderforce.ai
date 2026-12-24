/**
 * THE blocked-rename retry policy, pure: the caller injects the rename itself, so this module
 * imports no node builtin and sits in the package root (`@builderforce/agent-tools`), where every
 * consumer already resolves it — the bfi host's part files (`bfi-host/partFile.ts`, over
 * `fs.rename`) and the editor's local-first journal (`renameDurably`).
 *
 * A rename refused as blocked (EPERM / EBUSY / EACCES — another process holds the file open: an
 * engine mapping the weights, a scanner, an indexer) is retried after each of `delays`; any other
 * refusal, or the last blocked one, is thrown.
 */

/** The rename refusals of a target another process holds open. */
const RENAME_BLOCKED = new Set(['EPERM', 'EBUSY', 'EACCES']);

/** Whether `e` is a rename refused because another process holds the file open. */
export const isRenameBlocked = (e: unknown): boolean => {
    const code = (e as { code?: unknown } | null | undefined)?.code;
    return typeof code === 'string' && RENAME_BLOCKED.has(code);
};

/**
 * The bounded backoff a blocked rename is retried with on Windows, where a scanner or indexer
 * holds a fresh file open for moments: 5 tries over about 1 s (100 + 200 + 300 + 400 ms between them).
 */
export const RENAME_RETRY_DELAYS_MS: readonly number[] = [100, 200, 300, 400];

export interface RenameRetry {
    /** The platform (default the running process's, when there is one): only `win32` retries, unless {@link anyPlatform}. */
    platform?: string;
    /** Retry a blocked rename on every platform, not only win32 (default false). */
    anyPlatform?: boolean;
    /** The waits between tries (default {@link RENAME_RETRY_DELAYS_MS}); one more try than waits. */
    delays?: readonly number[];
    /** The wait between tries (default a timer); injectable for tests. */
    sleep?: (ms: number) => Promise<void>;
}

const timerSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The running process's platform, without assuming a Node global (the package root also loads in a Worker or a page). */
const hostPlatform = (): string | undefined => (globalThis as { process?: { platform?: string } }).process?.platform;

/**
 * Run `rename()`, retried after each of `delays` while it is refused as blocked ({@link isRenameBlocked})
 * on win32, or on every platform with `anyPlatform`. Any other refusal, or the last blocked one, is thrown.
 */
export async function retryBlockedRename(
    rename: () => Promise<void>,
    { platform = hostPlatform(), anyPlatform = false, delays = RENAME_RETRY_DELAYS_MS, sleep = timerSleep }: RenameRetry = {},
): Promise<void> {
    const waits = anyPlatform || platform === 'win32' ? delays : [];
    for (let attempt = 0; ; attempt++) {
        try {
            await rename();
            return;
        } catch (e) {
            if (!isRenameBlocked(e) || attempt >= waits.length) throw e;
            await sleep(waits[attempt]!);
        }
    }
}
