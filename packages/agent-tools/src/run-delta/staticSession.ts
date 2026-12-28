import { contentHash } from '@seanhogg/builderforce-memory/knowledge';
import type { ChangedFileInput, DeltaPorts, DeltaRegistries, SideFacts, SideText } from './contract.js';
import { computeRunDelta } from './engine/computeRunDelta.js';
import { normalizeEol } from './engine/text.js';
import { defaultDimensionRegistry } from './registry/dimensions.js';
import { isJsPath, isTestPath } from './rules/support/files.js';
import { sessionReport, type SessionDeltaReport, type SessionFinding } from './session.js';

const EMPTY_FACTS: SideFacts = {
    manifestGeneration: '', merkleRoot: '', findings: [], imports: new Map(), badges: new Map(), meta: {},
};

const encoder = new TextEncoder();

interface FileSides {
    path: string;
    before: string | null;
    after: string | null;
}

interface StaticOptions {
    runId?: string;
    registries?: DeltaRegistries;
    ruleIds?: readonly string[];
    contentMetrics?: boolean;
    /** A cold workspace scan can supply the same graph facts as the editor's indexed snapshot. */
    afterFacts?: SideFacts | Promise<SideFacts>;
    signal?: AbortSignal;
    /** The host's L3 analyzer port (e.g. the duplicates analyzer), fed through the same engine path. */
    analyze?: DeltaPorts['analyze'];
    /**
     * With an `analyze` port: the analyzer rows to enable, by tool (cloud and the CLI pass `['duplicates']`). Any other row would
     * report `not_measured` for a tool the host never bound. Absent: every row.
     */
    analyzerTools?: readonly string[];
    /** What a consolidation task names (`ConsolidationIntent.named`): a duplicate group named so is reported even outside the touched files. */
    named?: readonly string[];
    /** The most findings the report keeps (`sessionReport`'s `limit`). Absent: `SESSION_FINDINGS_LIMIT`. */
    limit?: number;
    /** Rule ids whose coverage the report states (`sessionReport`'s `coverage`): the standards ledger's rules. */
    coverage?: readonly string[];
}

function sideText(path: string, value: string | null): SideText | undefined {
    if (value === null) return undefined;
    const text = normalizeEol(value);
    return { path, text, hash: contentHash(encoder.encode(text)) };
}

/** Compare both supplied snapshots with every static dimension, before session filtering. */
export async function staticFileDelta(files: readonly FileSides[], options: StaticOptions = {}) {
    options.signal?.throwIfAborted();
    const texts = { before: new Map<string, SideText>(), after: new Map<string, SideText>() };
    const changed: ChangedFileInput[] = [];
    for (const file of files) {
        if (file.before === file.after) continue;
        const before = sideText(file.path, file.before);
        const after = sideText(file.path, file.after);
        if (before?.hash === after?.hash) continue;
        if (before) texts.before.set(file.path, before);
        if (after) texts.after.set(file.path, after);
        changed.push({
            path: file.path, beforeHash: before?.hash, afterHash: after?.hash,
            attribution: before ? 'run-modified-existing' : 'run-authored',
            status: before ? (after ? 'modified' : 'deleted') : 'added',
        });
    }

    const { analyzers, ...rest } = defaultDimensionRegistry(options.registries);
    // The analyzer rows stay only when the host feeds an analyze port; otherwise the static tier alone runs.
    const tools = options.analyzerTools && new Set(options.analyzerTools);
    const registry = options.analyze ? { ...rest, analyzers: tools ? analyzers?.filter((row) => tools.has(row.tool)) : analyzers } : rest;
    const selected = options.ruleIds && new Set(options.ruleIds);
    const metrics = options.contentMetrics
        ? registry.metrics.filter(metric => metric.reads.every(input => input === 'content')) : [];
    const delta = await computeRunDelta(
        { runId: options.runId ?? 'static-session', mode: 'interactive', files: changed },
        selected ? { ...registry, rules: registry.rules.filter((rule) => selected.has(rule.id)), metrics } : registry,
        {
            texts: async (side) => texts[side],
            facts: async side => side === 'after' && options.afterFacts ? options.afterFacts : EMPTY_FACTS,
            churn: async () => new Map(),
            pastScores: async () => [],
            ...(options.analyze ? { analyze: options.analyze } : {}),
        },
        { prefetchContent: options.afterFacts instanceof Promise },
    );
    options.signal?.throwIfAborted();
    return delta;
}

async function report(files: readonly FileSides[], options: StaticOptions): Promise<SessionDeltaReport> {
    const delta = await staticFileDelta(files, options);
    // With an analyzer port the delta spans whole trees, so the session's scope is the files this run touched.
    const page = { ...(options.limit !== undefined ? { limit: options.limit } : {}), ...(options.coverage ? { coverage: options.coverage } : {}) };
    return sessionReport(delta, options.analyze ? { paths: files.map((f) => f.path), ...(options.named ? { named: options.named } : {}), ...page } : page);
}

interface StaticSides {
    before(path: string): Promise<string | null>;
    after(path: string): Promise<string | null>;
}

export async function staticSessionDelta(
    paths: readonly string[], sides: StaticSides, signal?: AbortSignal, options: Omit<StaticOptions, 'signal' | 'ruleIds'> = {},
): Promise<SessionDeltaReport> {
    signal?.throwIfAborted();
    const files = await Promise.all([...new Set(paths)].map(async (path) => {
        const [before, after] = await Promise.all([sides.before(path), sides.after(path)]);
        return { path, before, after };
    }));
    return report(files, { ...options, signal });
}

export async function fileFindings(file: FileSides, ruleIds: readonly string[]): Promise<readonly SessionFinding[]> {
    if (!isJsPath(file.path) || isTestPath(file.path) || file.before === file.after) return [];
    return (await report([file], { ruleIds })).findings;
}
