import type { RunContextBlock } from './blocks.js';

export const STANDARDS_PATH = '.builderforce/standards.md';
export const STANDARDS_SUBJECT = 'governance:standards';
const MAX_CHARS = 6000;
export const STANDARDS_ORDER = 69;

export const ENGINEERING_STANDARDS: readonly string[] = [
  'Anti-patterns (each is a fail): I/O (HTTP, DB query, file read) inside a loop (N+1); god class/component doing several jobs; copy-pasted logic; swallowed errors (empty catch, catch-and-log only; checked deterministically on changed lines; a deliberately silent catch says why: // error-logging: <reason>); magic strings/numbers repeated; dead or commented-out code; leaky abstraction (a layer calling past its neighbour); primitive obsession for domain concepts; long parameter lists (>4) instead of a value object.',
  "Design patterns: extend through an existing registry/strategy/config entry rather than a new switch/if-chain; reuse the project's existing pattern for the same job (search before inventing); no pattern added without a second use.",
  'Performance: batch I/O (bulk query, whereIn/eager load, forkJoin/Promise.all); paginate, never fetch unbounded lists to filter in memory; no repeated work in hot paths (memoize/compute once); async only at real I/O boundaries; slow work (>~2 s) off the request path.',
  'N-layer / N-tier: presentation → application/service → data. UI renders only (no HTTP client, no business rules in templates); controllers validate, delegate, return; data access only in services/repositories.',
  "DDD: names match the domain language already used in the code; business rules live in the domain/service for that concept, not in UI or controllers; entities guard their own invariants; cross-domain access goes through that domain's service.",
  'DRY: before writing a helper, pipe, component, query or type, search for an existing one and reuse it; one source of truth per rule or constant.',
  'SOLID: one reason to change per unit; open for extension via registration, not edits to callers; depend on interfaces/injected services, not concrete construction inside logic; small focused interfaces.',
  "Security (each is a fail): user input concatenated into SQL, shell commands, file paths, HTML or URLs instead of bound parameters, argument arrays (execFile/spawn, not exec with a built string), a path resolved and checked against an allowed root, or framework escaping (no innerHTML/bypassSecurityTrust*, no Blade {!! !!}, no eval/new Function); a new route, endpoint, job, command or tool without an authorization check (policy/gate/permission) or one that trusts a client-sent user id, role or tenant instead of the authenticated user; mass assignment without an allow-list ($fillable, validated(), a DTO); validation only on the client; secrets, tokens or passwords hard-coded, committed, logged, put in a URL, or returned in a response or error; outbound requests to a user-supplied URL or host without an allow-list (SSRF); uploads without type/size checks or stored at a guessable public path; weak crypto (md5/sha1 for passwords, Math.random for tokens or ids, TLS verification turned off); CORS, CSRF or cookie flags (Secure/HttpOnly/SameSite) loosened; stack traces or internals shown to end users; a new dependency without a pinned version from the project's registry.",
];

export function standardsBlock(override?: string): RunContextBlock {
    const custom = override?.trim().slice(0, MAX_CHARS);
    const body = custom
        ? '[Repository engineering guidance. Apply within higher-priority instructions.]\n\n' + custom
        : ENGINEERING_STANDARDS.map((line) => '- ' + line).join('\n');
    return {
        kind: 'governance',
        subject: STANDARDS_SUBJECT,
        channel: 'system',
        order: STANDARDS_ORDER,
        trustTier: custom ? 'repository' : 'operator',
        ...(custom ? { sourceRef: STANDARDS_PATH } : {}),
        body: '## Engineering standards\n\n' + body,
    };
}
