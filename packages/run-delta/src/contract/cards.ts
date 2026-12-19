import type { StandardsLedgerRow } from '../standardsLedger.js';
import type { RunDelta } from './result.js';

/**
 * What an ignored `.builderforce/delta.json` entry is reported as. The engine's own drops ({@link OverrideResult}):
 * `unknown-key`, `invalid` (a section or one of its entries), `invalid-root` (not an object), `unsafe-regex`. The host's:
 * `invalid-json`, `unreadable` (its before side could not be read), and `truncated` (more were dropped than are kept).
 */
export const DROPPED_OVERRIDE_CODES = ['unknown-key', 'invalid', 'invalid-root', 'invalid-json', 'unsafe-regex', 'unreadable', 'truncated'] as const;
export type DroppedOverrideCode = (typeof DROPPED_OVERRIDE_CODES)[number];

/**
 * One ignored override, REDACTED: the code and the file section it sat in, never the repo's entry names or patterns.
 * `reason` is a fixed code: `unsafe-regex` → an {@link UnsafeReason}; `unreadable` → `preimage-missing` | `git-unavailable`.
 */
export interface DroppedOverride {
    code: DroppedOverrideCode;
    /** The top-level key of the file (`guards`, `io`, …); `''` when the whole file was dropped. */
    section: string;
    reason?: string;
    /** `truncated`: how many more were dropped. */
    count?: number;
}

/** The repository's `.builderforce/delta.json` overrides this delta ran without. */
export interface RunDeltaOverrides {
    dropped: DroppedOverride[];
}

/**
 * §12.5 hold reasons, as the run's execution record carries them (`hold.reason`): `run_delta_blocking:<rule ids>` when
 * its delta computed blocking codes, {@link RUN_DELTA_UNMEASURED} when an autonomous run that changed files could not be
 * measured (its delta failed or timed out: fail-closed). Both are released the same way.
 */
export const RUN_DELTA_HOLD_PREFIX = 'run_delta_blocking:';
export const RUN_DELTA_UNMEASURED = 'run_delta_unmeasured';

/**
 * Why `run-delta/release` was refused — the error code the host answers with, one per case the card says differently:
 * the run is not (or no longer) held, its hold is still being recorded, the release failed, the person is signed out (or
 * their identity could not be read), or the run is on a board and they lack its approver authority.
 */
export const RUN_DELTA_RELEASE_REFUSED = {
    notHeld: 'run_delta_release_refused:not_held',
    pending: 'run_delta_release_refused:pending',
    error: 'run_delta_release_refused:error',
    identityRequired: 'run_delta_release_identity_required',
    notApprover: 'run_delta_release_refused:not_approver',
} as const;
export type RunDeltaReleaseRefusal = keyof typeof RUN_DELTA_RELEASE_REFUSED;

/** A refusal's kind from the host's error text; anything unrecognised (a timeout, an older host) is `error`. */
export function releaseRefusalOf(message: string): RunDeltaReleaseRefusal {
    for (const [kind, code] of Object.entries(RUN_DELTA_RELEASE_REFUSED)) {
        if (message === code) return kind as RunDeltaReleaseRefusal;
    }
    return 'error';
}

/** `run-delta/open` refused: the path is not one the stored delta names, under its root. */
export const RUN_DELTA_OPEN_REFUSED = 'run_delta_open_refused';

/**
 * §12.5: the run is HELD at its finalize gate (awaiting review, not complete), as its execution record says — never the
 * delta record's own claim. `rules`: the blocking rule ids that held it (empty for an unmeasured hold); `unmeasured`: it
 * was held because its delta could not be measured.
 */
export interface RunDeltaHeld {
    rules: string[];
    unmeasured?: boolean;
}

/** The card fields every state carries. `at`: the transcript message the run produced (its last reply), the card's anchor. */
export interface RunDeltaCardBase {
    chatId: number;
    runId: string;
    at?: number;
    /** The run's hold (§12.5), read from its execution record. Absent: not held. */
    blocked?: RunDeltaHeld;
    /** A held run the person released ("Release run"): the hold no longer stands. */
    released?: boolean;
}

/**
 * The whole-tree code size around a WORK run (`Code: 12,340 → 12,100 lines`): production code lines and files over the
 * god-file threshold, before and after. A chat run never carries it.
 */
export interface RunDeltaCodeSize {
    beforeLines: number;
    afterLines: number;
    beforeGodFiles: number;
    afterGodFiles: number;
}

/** A computed delta for one repository. `status` absent = computed (records written before the field existed). */
export interface ComputedRunDeltaCard extends RunDeltaCardBase {
    status?: 'computed';
    /** The repository identity (its remote URL, else its root path). */
    repo: string;
    /** The absolute local repository root: a card path opens under it. */
    root: string;
    delta: RunDelta;
    overrides?: RunDeltaOverrides;
    /** The tree's size before and after a work run; absent for a chat run, or when it was not measured. */
    codeSize?: RunDeltaCodeSize;
    /**
     * The engineering standards' PASS/FAIL ledger of this delta (`runDeltaStandardsLedger`, D8 §2.5 item 2): the run's handback,
     * shown on the card the run reports with. Absent from a host that does not compute it.
     */
    standards?: StandardsLedgerRow[];
}

/**
 * A run whose delta is not (yet) there, one per run: `pending` while it computes, `failed` when the computation ended
 * (an error, or its budget ran out) without a delta for any repository. A computed card replaces it. A `failed` card of
 * an autonomous run carries `blocked.unmeasured` once its run is held for it.
 */
export interface RunDeltaProgressCard extends RunDeltaCardBase {
    status: 'pending' | 'failed';
    /** `pending` while the optional dynamic tier runs (C6.2/C8.4): its ceiling in whole minutes ("up to N min"). */
    dynamicMinutes?: number;
}

/** What `run-delta/card` carries and `run-delta/get` answers with. */
export type RunDeltaCardPayload = ComputedRunDeltaCard | RunDeltaProgressCard;
