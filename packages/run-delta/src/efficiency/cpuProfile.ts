/**
 * efficiency/cpuProfile.ts — a V8 `.cpuprofile` reduced to SELF time by module and by function, the input of
 * `efficiency.hotspot`. Pure and structural (the host reads the file; nothing here touches `node:fs`).
 *
 * Attribution: each sample is charged to the node it landed on (self time). A module is the frame's URL made relative to
 * `repoRoot` when one is given and the frame is the repo's own source (`api/src/…`); otherwise it is normalized to its
 * `packages/…` / `node_modules/…` form — everything up to the LAST `/packages/` or `/node_modules/` is dropped, so a pnpm
 * store path `…/node_modules/.pnpm/x/node_modules/y/…` becomes `node_modules/y/…` — and a frame with no URL is charged to
 * its function name (`(garbage collector)`, `(root)`). Weights are sample counts by default, or each sample's
 * `timeDeltas` entry (negative deltas count 0) with `weight: 'time'`.
 *
 * NOT CPU WORK: `(idle)` (the thread waiting) and `(program)` (V8 time not attributable to any script) samples are dropped
 * from BOTH the total and the attribution, so a share is a share of the run's own JavaScript work and an idle-heavy profile
 * does not dilute a real hot spot. `(garbage collector)` is KEPT as its own module row: GC is caused by the run's allocations.
 * `totalSamples` counts the samples kept.
 */

import { toPosixPath, toRepoKey } from '@builderforce/code/walk';
import { compareStr } from '../engine/text.js';
import type { CpuProfileSummary, FunctionSelfTime, ModuleSelfTime } from './contract.js';

/** The structural subset of a V8 profile node this reads. */
export interface CpuProfileNode {
    id: number;
    callFrame: { functionName: string; url: string; lineNumber: number };
}

export interface CpuProfile {
    nodes: readonly CpuProfileNode[];
    /** Node id of each sample. */
    samples: readonly number[];
    /** µs before each sample (parallel to `samples`). */
    timeDeltas?: readonly number[];
}

export interface CpuProfileOptions {
    /** `samples` (default): every sample weighs 1. `time`: a sample weighs its `timeDeltas` entry (falls back to 1 when absent). */
    weight?: 'samples' | 'time';
    /** The repo's root directory (any slash form, `file://` allowed): frames inside it become repo-relative module paths. */
    repoRoot?: string;
}

const ROOTED = /^.*\/(packages|node_modules)\//;

/** V8's pseudo-frames that are not the run's CPU work (see the file comment). */
const NOT_WORK: ReadonlySet<string> = new Set(['(idle)', '(program)']);
const isWork = (node: CpuProfileNode | undefined): node is CpuProfileNode =>
    node !== undefined && !(node.callFrame.url === '' && NOT_WORK.has(node.callFrame.functionName));

/** `file://` and backslashes normalized (THE separator rule, `@builderforce/code/walk` `toPosixPath`). */
const slashed = (path: string): string => toPosixPath(path).replace(/^file:\/\/\/?/, '');

/** `path` relative to `repoRoot` (both as repo keys, `toRepoKey`; a drive root compares case-insensitively), or undefined when outside it. */
function underRoot(path: string, repoRoot: string): string | undefined {
    const root = toRepoKey(slashed(repoRoot));
    if (!root) return undefined;
    const bare = toRepoKey(path);
    const fold = /^[a-z]:\//i.test(root) ? (s: string) => s.toLowerCase() : (s: string) => s;
    return fold(bare).startsWith(`${fold(root)}/`) ? bare.slice(root.length + 1) : undefined;
}

/**
 * A frame URL as a module path. With `repoRoot`, a frame inside the repo is made repo-relative (`api/src/…`,
 * `clients/vscode/src/…`, `frontend/src/…`), after `file://` and backslash normalization. A dependency frame (any
 * `/node_modules/` path) and a frame outside the root fall back to the `packages/…` / `node_modules/…` form.
 */
export function normalizeProfileUrl(url: string, repoRoot?: string): string {
    const path = slashed(url);
    const relative = repoRoot !== undefined && !`/${path}`.includes('/node_modules/') ? underRoot(path, repoRoot) : undefined;
    return relative ?? path.replace(ROOTED, '$1/');
}

const moduleOf = (frame: CpuProfileNode['callFrame'], repoRoot: string | undefined): string =>
    normalizeProfileUrl(frame.url, repoRoot) || frame.functionName || '(unknown)';

const byWeight = <T extends ModuleSelfTime>(tie: (a: T, b: T) => number) => (a: T, b: T): number => b.samples - a.samples || tie(a, b);

export function summarizeCpuProfile(profile: CpuProfile, opts: CpuProfileOptions = {}): CpuProfileSummary {
    const nodes = new Map(profile.nodes.map((n) => [n.id, n]));
    const deltas = opts.weight === 'time' ? profile.timeDeltas : undefined;
    const selfByNode = new Map<number, number>();
    let total = 0;
    let kept = 0;
    profile.samples.forEach((id, i) => {
        if (!isWork(nodes.get(id))) return;
        const w = deltas ? Math.max(0, deltas[i] ?? 0) : 1;
        selfByNode.set(id, (selfByNode.get(id) ?? 0) + w);
        total += w;
        kept += 1;
    });

    const modules = new Map<string, number>();
    const functions = new Map<string, Omit<FunctionSelfTime, 'share'>>();
    for (const [id, w] of selfByNode) {
        const node = nodes.get(id);
        if (!isWork(node)) continue;
        const module = moduleOf(node.callFrame, opts.repoRoot);
        const fn = node.callFrame.functionName || '(anon)';
        const line = node.callFrame.lineNumber + 1;
        modules.set(module, (modules.get(module) ?? 0) + w);
        const key = `${module}\u0000${fn}\u0000${line}`;
        const cur = functions.get(key);
        functions.set(key, { module, function: fn, line, samples: (cur?.samples ?? 0) + w });
    }
    const share = (w: number): number => (total === 0 ? 0 : w / total);

    const selfByModule: ModuleSelfTime[] = [...modules]
        .map(([module, samples]) => ({ module, samples, share: share(samples) }))
        .sort(byWeight((a, b) => compareStr(a.module, b.module)));
    const selfByFunction: FunctionSelfTime[] = [...functions.values()]
        .map((f) => ({ ...f, share: share(f.samples) }))
        .sort(byWeight((a, b) => compareStr(a.module, b.module) || compareStr(a.function, b.function) || a.line - b.line));
    return { totalSamples: kept, selfByModule, selfByFunction };
}
