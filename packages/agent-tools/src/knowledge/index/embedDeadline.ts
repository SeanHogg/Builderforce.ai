/**
 * A bound on every embedding a host index asks for (OWN-G033). The model is one per machine and the rebuilds of all roots
 * take turns on it, so a call that never settles would hold them all, and the writes of the index whose last round it is.
 */

import { withinMsOrThrow } from '@builderforce/code/schedule';
import type { EmbedderPort } from '@seanhogg/builderforce-memory/knowledge';

/** A model that is just loading may take this long before its first vector. */
const DEADLINE_MS = 60_000;
/** Plenty for one card on a slow machine's CPU. */
const DEADLINE_PER_TEXT_MS = 2_000;

/** How long embedding `texts` texts may take. */
export const embedDeadlineMs = (texts: number): number => DEADLINE_MS + texts * DEADLINE_PER_TEXT_MS;

/** `embedder`, whose calls reject once they take longer than `deadlineMs` allows. */
export function withEmbedDeadline(embedder: EmbedderPort, deadlineMs: (texts: number) => number = embedDeadlineMs): EmbedderPort {
    return {
        fingerprint: embedder.fingerprint,
        dims: embedder.dims,
        embed: async (texts) => {
            const ms = deadlineMs(texts.length);
            return withinMsOrThrow(embedder.embed(texts), ms, () => new Error(`knowledge index: embedding ${texts.length} text(s) did not settle within ${ms} ms`));
        },
    };
}
