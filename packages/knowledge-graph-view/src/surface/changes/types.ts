/**
 * The Changes port: what an agent is writing right now, as the host knows it. The view draws it as the Changes sheet of the Answer column, a chip in the header
 * and a paint on the picture (`surface/changes/`). A host with no port (`KnowledgeGraphViewProps.changes` absent) gets none of the three.
 *
 * VS Code reads the working tree (line counts known, no ticket or agent); the browser reads the cloud runs' recorded writes (ticket, agent and time known, the
 * lines loaded on expand through `readHunks`).
 */

export type WorkingChangeStatus = 'added' | 'modified' | 'deleted' | 'renamed';

export interface WorkingChangeRow { kind: 'context' | 'add' | 'del'; text: string }

export interface WorkingChangeHunk { header: string; rows: readonly WorkingChangeRow[] }

export interface WorkingChange {
    /** Path relative to the reviewed root, POSIX. */
    path: string;
    status: WorkingChangeStatus;
    /** Line counts when the host has them (VS Code). Absent => the row shows `at` instead. */
    added?: number;
    removed?: number;
    /** Who wrote it and for which ticket, when the host records it (cloud). */
    agent?: string;
    ticketId?: number;
    /** ISO time of the latest write. */
    at?: string;
    /** Inline diff when the host has it. */
    hunks?: readonly WorkingChangeHunk[];
}

export interface WorkingChangeSet {
    files: readonly WorkingChange[];
    /** An agent run is live. */
    running: boolean;
    /** Monotonic count of writes seen; a rise means "the agent just wrote". */
    writes: number;
    origin: 'workingTree' | 'cloudRuns';
}

export interface WorkingChangesPort {
    current(): WorkingChangeSet | null;
    subscribe(listener: () => void): () => void;
    /** Hunks of one file when the set carried none (cloud), read on expand. */
    readHunks?(path: string): Promise<readonly WorkingChangeHunk[]>;
    /** Open the file's diff in the host. Absent => no button. */
    open?(path: string): void;
}
