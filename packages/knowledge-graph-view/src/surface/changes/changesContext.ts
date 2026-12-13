/**
 * What the Changes sheet reads, handed to it by context: a registry panel takes `PanelProps` only, so the port, the set and the review hand-off reach it here
 * rather than through every layer between the root and the Answer column.
 */

import { createContext } from 'react';
import type { WorkingChangeSet, WorkingChangesPort } from './types';

export interface ChangesPanelData {
    port: WorkingChangesPort;
    set: WorkingChangeSet | null;
    /** The reviewed root the files' paths are relative to (null until a root is loaded). */
    rootId: string | null;
    /** The graph has a review, so "the answers were read before these edits" is true. */
    reviewed: boolean;
    /** Whether the edited shapes are lit in the picture now: `lit`, withheld by an open comparison, not drawn by the camera on show (only the stage cameras paint), or the stage fell back to the List. */
    lights: 'lit' | 'comparing' | 'needStage' | 'stageFailed';
    /** Starts the existing review update (the same one the Answer's as-of line runs); absent when the host cannot review. */
    onUpdateReview: (() => void) | undefined;
}

/** Null outside a view that has a Changes port: the sheet then draws nothing. */
export const ChangesPanelContext = createContext<ChangesPanelData | null>(null);
