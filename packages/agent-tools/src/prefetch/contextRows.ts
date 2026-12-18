/**
 * The SHARED context rows of the PreFetch registry — `symbols.where-defined` and `context.pre-search`
 * — defined ONCE here (id, surfaces, match rules), with the ONE assembly every host calls ({@link rowsForSurface}) and
 * the executors that run over any host's `CapabilityProvider` ({@link contextExecutors}, what on-prem runs; the editor
 * injects its memoized context-pack computations through the `ContextCapabilities` seam, the executor bodies stay here).
 *
 * `surfaces` is the TRUTH of where a row can run, not an aspiration:
 *
 *   - `symbols.where-defined` and `context.pre-search` read a workspace's definition index and search it — the editor and
 *     on-prem have a workspace; the web chat and the cloud have none (the web's knowledge index is `knowledge.ask`);
 *   - memory is NOT a gate row: the run's memory-first short-circuit (`runMemory.lookupMemoryAnswer`, over the
 *     run request's own `evermind.answer`) settles it outside the gate, so no PreFetch row exists for it.
 *
 * Labels are `prefetch.action.<id>` in every host's catalog.
 */

import type { CapabilityProvider, SymbolFindResult } from '../capabilities.js';
import { answerWhereDefined, WHERE_DEFINED_LEAD } from '../symbolAnswer.js';
import { definitionsInSearchHits, preSearch } from '../preSearch.js';
import { escapeRegex } from '@builderforce/code/parse';
import type { PrefetchRow, PrefetchRunner } from './contract.js';

/** The pre-turn context pack's deadline: a context row is a turn's preamble, bounded like the pack itself. */
export const CONTEXT_PREFETCH_BUDGET_MS = 1_500;

export const SYMBOLS_WHERE_DEFINED = 'symbols.where-defined';
export const CONTEXT_PRE_SEARCH = 'context.pre-search';

export type PrefetchSurface = PrefetchRow['surfaces'][number];

/** The context rows. Order is the registry order. */
export const CONTEXT_PREFETCH_ROWS: readonly PrefetchRow[] = [
    {
        id: SYMBOLS_WHERE_DEFINED,
        kind: 'answer',
        sideEffect: 'read',
        surfaces: ['vscode', 'onprem'],
        patterns: [WHERE_DEFINED_LEAD],
        examples: ['where is fooBar defined', 'which file defines Widget', 'find the definition of parseConfig', 'where are the routes declared'],
        budgetMs: CONTEXT_PREFETCH_BUDGET_MS,
        labelKey: `prefetch.action.${SYMBOLS_WHERE_DEFINED}`,
    },
    {
        id: CONTEXT_PRE_SEARCH,
        kind: 'prefetch',
        sideEffect: 'read',
        surfaces: ['vscode', 'onprem'],
        examples: ['fix the bug in parseConfig', 'how does resolveMembership work', 'what calls createRunHost', 'update the Widget component'],
        budgetMs: CONTEXT_PREFETCH_BUDGET_MS,
        labelKey: `prefetch.action.${CONTEXT_PRE_SEARCH}`,
    },
];

/**
 * THE assembly: the rows of `rows` this `surface` is offered — those that DECLARE the surface AND whose executor the host
 * supplies (`supplied`: the ids it has an executor for). A row is registered exactly where it is declared and runnable, so
 * the registry never carries a row no executor of this host can run, and no declared surface is left unserved silently.
 */
export function rowsForSurface(
    surface: PrefetchSurface,
    supplied: Iterable<string>,
    rows: readonly PrefetchRow[] = CONTEXT_PREFETCH_ROWS,
): PrefetchRow[] {
    const have = new Set(supplied);
    return rows.filter((r) => r.surfaces.includes(surface) && have.has(r.id));
}

/**
 * The context executors a `CapabilityProvider` can back: `symbols.where-defined` needs its definition index
 * (`symbols`), `context.pre-search` its index or its text search (`repoRead`). A missing capability omits the executor,
 * so {@link rowsForSurface} omits the row.
 */
export function contextExecutors(caps: CapabilityProvider, seam: ContextCapabilities = {}): Record<string, PrefetchRunner> {
    return seamExecutors({
        whereDefined: seam.whereDefined ?? capsWhereDefined(caps),
        preSearch: seam.preSearch ?? capsPreSearch(caps),
    });
}

/**
 * The context executors over a host's own capabilities alone (no provider): the editor, which computes both answers
 * itself. The total seam type makes it exhaustive —a capability added to {@link ContextCapabilities} fails to compile at every
 * host that has not supplied it, instead of being silently absent.
 */
export function seamExecutors(seam: TotalContextCapabilities): Record<string, PrefetchRunner> {
    const { whereDefined, preSearch: preSearchFn } = seam;
    const out: Record<string, PrefetchRunner> = {};
    if (whereDefined) {
        out[SYMBOLS_WHERE_DEFINED] = {
            async run(request, signal) {
                const text = await whereDefined(request, signal);
                return text ? { actionId: SYMBOLS_WHERE_DEFINED, text } : undefined;
            },
        };
    }
    if (preSearchFn) {
        out[CONTEXT_PRE_SEARCH] = {
            async run(request, signal) {
                const text = await preSearchFn(request, signal);
                return text ? { actionId: CONTEXT_PRE_SEARCH, text } : undefined;
            },
        };
    }
    return out;
}

/** One context capability: the request in, the answer / context block out (undefined ⇒ nothing to say). */
export type ContextCapability = (request: string, signal: AbortSignal) => Promise<string | undefined>;

/**
 * The injected seam of {@link contextExecutors}: a host that computes an answer its own way (the editor's memoised
 * context-pack functions) supplies it here; the executor bodies stay in this module. Absent ⇒ derived from the provider.
 */
export interface ContextCapabilities {
    whereDefined?: ContextCapability;
    preSearch?: ContextCapability;
}

/** {@link ContextCapabilities} with every key present (each may still be `undefined` = "this host cannot"). */
// `Record` (not a homomorphic `-?` mapped type, which strips the explicit `| undefined` again) keeps every key required
// while letting each value be `undefined`.
export type TotalContextCapabilities = Record<keyof ContextCapabilities, ContextCapability | undefined>;

/** `symbols.where-defined` over a provider's definition index (and its tree search as the cold-index fallback). */
function capsWhereDefined(caps: CapabilityProvider): ContextCapability | undefined {
    const { symbols, repoRead } = caps;
    if (!symbols) return undefined;
    return async (request, signal) => (await answerWhereDefined(request, async (name): Promise<SymbolFindResult> => {
        const indexed = await symbols.find(name, { limit: 50 });
        if (indexed.matches?.some((m) => m.name === name && m.kind !== 'heading') || !repoRead) return indexed;
        // The index misses it (cold or stale): the tree's own text search finds the definition line.
        const hits = await repoRead.searchCode(escapeRegex(name), undefined, { signal });
        return { ok: hits.ok, matches: definitionsInSearchHits(name, hits) };
    })) ?? undefined;
}

/** `context.pre-search` over a provider's definition index or tree search. */
function capsPreSearch(caps: CapabilityProvider): ContextCapability | undefined {
    const { symbols, repoRead } = caps;
    if (!symbols && !repoRead) return undefined;
    return async (request, signal) => {
        const result = await preSearch(request, {
            ...(symbols ? { findSymbol: (name: string) => symbols.find(name, { limit: 50 }) } : {}),
            ...(repoRead ? { searchText: (query: string, sig?: AbortSignal) => repoRead.searchCode(query, undefined, { signal: sig ?? signal }) } : {}),
        }, { signal });
        return result.block || undefined;
    };
}
