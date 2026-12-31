/** What a host injects into one root's knowledge index (`hostIndex.ts`): its files, embedder, idle scheduler, seed and sinks. */

import type { EmbedderPort, IndexParams } from '@seanhogg/builderforce-memory/knowledge';
import type { HostKnowledgeIndexCore, IdleScheduler, KnowledgeIndexFiles } from './contract.js';
import type { ReadGateOptions } from './readGate.js';

export interface HostIndexOptions {
    /** The host whose generation this index stores. Defaults to native. */
    embeddingHost?: 'native' | 'web';
    rootId: string;
    /** The index file; absent (or no `files`) ⇒ in memory only. */
    path?: string;
    /** The files earlier embedding generations keep for this root, newest first (`olderIndexPaths`): read when `path` has none, never written. */
    olderPaths?: readonly string[];
    files?: KnowledgeIndexFiles;
    /** The warm embedder right now (`resolveWarmEmbedder`); undefined ⇒ exact + lexical only. */
    embedder?: () => Promise<EmbedderPort | undefined>;
    idle: IdleScheduler;
    /** Fills the root on first use (the workspace repository: the code pack). Runs in the background. */
    seed?: (index: HostKnowledgeIndexCore) => Promise<void>;
    /** A review must publish after the workspace seed it supersedes. Reads can use the current index throughout. */
    waitForSeed?: () => Promise<void> | undefined;
    params?: Partial<IndexParams>;
    onError?: (e: unknown) => void;
    /** Told when searches lose the vector tier to a rebuild (or a newer engine's vectors), and when they have it back. */
    notice?: (e: Error) => void;
    /** The scheduled idle pass does not wait for the rebuild it starts, so a shared scheduler serves the other indexes meanwhile. `flush` always waits. */
    detachRebuild?: boolean;
    /**
     * The yield of a graph upsert's card build and slices (asked after every card), and of the load-time signature recording
     * of a stored index (asked after every stored card, `recordStoredSignatures`). Default: one time budget for all of the
     * index's commits, which can follow each other without a turn between, and a fresh one per load (`upsertBudget`). Tests inject one.
     */
    pause?: () => Promise<void>;
    /** How long embedding `texts` texts may take before it counts as failed (`embedDeadline.ts`). Tests inject one. */
    embedDeadlineMs?: (texts: number) => number;
    /** How long a write waits for running reads, and its timer (`readGate.ts`). Tests inject them. */
    readDrain?: Pick<ReadGateOptions, 'drainTimeoutMs' | 'timer'>;
}
