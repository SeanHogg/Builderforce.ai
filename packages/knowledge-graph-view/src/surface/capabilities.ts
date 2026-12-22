/**
 * The fundamentals checklist behind "What am I missing?" (the mockup's `GHOSTS`, M:2054-2059): capabilities a working
 * app is expected to have — a health check, rate limiting, an error boundary, backups. A capability is PRESENT when a
 * source file's name or a symbol's name says it (the file `health.ts`, the function `healthCheck()` inside `routes.ts`);
 * the rest are missing, and the world stands a named ghost building for each on an empty lot (`capabilityLots`). Pure and
 * worker-safe: rows are data, nothing branches on an id, and it reads only the file and symbol refs the graph already
 * carries, so the web, the VSIX and a review all answer it the same way.
 *
 * Names are read as WORDS (camelCase, kebab and snake split; a file by its base name), so `healthcare/` or `HealthBar.tsx`
 * is no health check. Tests and non-source files (docs, notes, `rate-limit.test.ts`, `backup-notes.md`) never count: a
 * test of a capability, or a note about one, is not the capability. The check is by name, deterministic and cheap: it
 * says "nothing in the code is called this", not "this is proven absent"; the ghost's ask lets the person say "not now".
 */

export type CapabilityId = 'health' | 'rate' | 'error' | 'backup';

export interface CapabilityDef {
    id: CapabilityId;
    /** Matched against a name's words joined by `-` (`health-check`): a hit means the app has it. */
    words: RegExp;
    /** The files it would go in, best first (the mockup's `GHOSTS[].file`: the server, the router, the app layout, the db). */
    targets: readonly RegExp[];
    /** The line the mockup's run adds there (`GHOSTS[].line`): code, so data, never translated. */
    line: string;
}

const SRC = '\\.(ts|js|mjs|cjs)$';
const UI = '\\.(tsx|jsx)$';
const word = (alternatives: string) => new RegExp(`(^|-)(${alternatives})(-|$)`);

export const CAPABILITIES: readonly CapabilityDef[] = [
    {
        id: 'health', words: new RegExp(`${word('health-(check|checks|route|endpoint|handler|probe)|healthz|healthcheck|liveness|readiness').source}|^health$`),
        targets: [new RegExp(`(^|/)server${SRC}`), new RegExp(`(^|/)(app|index|main)${SRC}`)],
        line: "  if (req.url === '/health') return res.end('ok');",
    },
    {
        id: 'rate', words: word('rate-limit\\w*|ratelimit\\w*|throttl\\w*|limiter'),
        targets: [new RegExp(`(^|/)(router|routes)${SRC}`), new RegExp(`(^|/)middleware${SRC}`)],
        line: '  if (!limiter.take(req)) { res.statusCode = 429; return res.end(); }',
    },
    {
        id: 'error', words: word('error-boundary|errorboundary|component-did-catch|get-derived-state-from-error'),
        targets: [new RegExp(`(^|/)layout${UI}`), new RegExp(`(^|/)(_app|App|root)${UI}`)],
        line: '  <ErrorBoundary fallback={<p>Something went wrong.</p>}>{children}</ErrorBoundary>',
    },
    {
        id: 'backup', words: word('backups?|db-dump'),
        targets: [new RegExp(`(^|/)(db|database)${SRC}`)],
        line: "export const backup = () => db.dump('nightly');",
    },
];

export const capabilityDef = (id: CapabilityId): CapabilityDef => CAPABILITIES.find((c) => c.id === id)!;

const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rb|java|kt|cs|rs|php|swift)$/i;
const TEST = /(^|\/)(__tests__|__mocks__|tests?|spec|e2e|fixtures?)\/|\.(test|spec|stories)\.[a-z]+$/i;
const DOCS = /(^|\/)docs?\//i;

/** A file path (after any `src:x::` prefix) that holds code a capability could live in: source, not a test or a doc. */
export function isCapabilitySource(path: string): boolean {
    return SOURCE.test(path) && !TEST.test(path) && !DOCS.test(path);
}

const wordsOf = (name: string): string =>
    name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

/**
 * A name's words, or null when it cannot hold a capability. A symbol ref (`<file>#name`) is its name, kept only when its
 * file is source; a path is its base name without the extension, kept only when it is source; a bare name is itself.
 */
export function capabilityWords(name: string): string | null {
    const hash = name.lastIndexOf('#');
    const file = (hash >= 0 ? name.slice(0, hash) : name).replace(/^[^/]*::/, '');
    const isPath = hash >= 0 || file.includes('/') || /\.[A-Za-z0-9]+$/.test(file);
    if (isPath && !isCapabilitySource(file)) return null;
    if (hash >= 0) return wordsOf(name.slice(hash + 1));
    if (!isPath) return wordsOf(name);
    const base = file.slice(file.lastIndexOf('/') + 1);
    return wordsOf(base.replace(/\.[^.]+$/, ''));
}

/** The capabilities no source file or symbol in `names` answers, in the checklist's order. */
export function missingCapabilities(names: Iterable<string>): CapabilityId[] {
    const open = new Set(CAPABILITIES.map((c) => c.id));
    for (const name of names) {
        const words = capabilityWords(name);
        if (words === null) continue;
        for (const c of CAPABILITIES) if (open.has(c.id) && c.words.test(words)) open.delete(c.id);
        if (open.size === 0) break;
    }
    return CAPABILITIES.filter((c) => open.has(c.id)).map((c) => c.id);
}

const depth = (path: string): number => path.split('/').length;

/**
 * The file a missing capability would go in: among the source paths its best target matches, the shallowest (the entry
 * `api/src/index.ts`, not `api/src/utils/strings/index.ts`), then the next target; none ⇒ null.
 */
export function capabilityTarget(id: CapabilityId, paths: readonly string[]): string | null {
    for (const target of capabilityDef(id).targets) {
        const hits = paths.filter((p) => target.test(p) && isCapabilitySource(p));
        if (hits.length) return hits.reduce((best, p) => (depth(p) < depth(best) || (depth(p) === depth(best) && p < best) ? p : best));
    }
    return null;
}
