/**
 * A bound on every embedding a host index asks for (OWN-G033). The model is one per machine and the rebuilds of all roots
 * take turns on it, so a call that never settles would hold them all, and the writes of the index whose last round it is.
 */

import { withinMsOrThrow } from '@builderforce/code/schedule';
import type { HostEmbedderPort } from './contract.js';

/** A model that is just loading may take this long before its first vector. */
const DEADLINE_MS = 60_000;
/** Plenty for one card on a slow machine's CPU. */
const DEADLINE_PER_TEXT_MS = 2_000;

/** How long embedding `texts` texts may take. */
export const embedDeadlineMs = (texts: number): number => DEADLINE_MS + texts * DEADLINE_PER_TEXT_MS;

/** `embedder`, whose calls reject once they take longer than `deadlineMs` allows. */
export function withEmbedDeadline(embedder: HostEmbedderPort, deadlineMs: (texts: number) => number = embedDeadlineMs): HostEmbedderPort {
    const within = <T>(work: Promise<T>, texts: number): Promise<T> => {
        const ms = deadlineMs(texts);
        return withinMsOrThrow(work, ms, () => new Error(`knowledge index: embedding ${texts} text(s) did not settle within ${ms} ms`));
    };
    return {
        fingerprint: embedder.fingerprint,
        dims: embedder.dims,
        ...(embedder.ranking ? { ranking: embedder.ranking } : {}),
        embed: async (texts) => within(embedder.embed(texts), texts.length),
        ...(embedder.embedCounted ? { embedCounted: async (texts: string[]) => within(embedder.embedCounted!(texts), texts.length) } : {}),
    };
}
