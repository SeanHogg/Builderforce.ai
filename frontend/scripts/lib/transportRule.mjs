import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';

const ALLOWED = new Map([
  ['apiClient.ts', 'It is the transport.'],
  [
    'previewCapture/captureScript.ts',
    'The fetch is the SOURCE TEXT of a script installed into the preview page (another origin), which reads the page\'s own images and fonts to inline them into a capture. It never runs in this app and never calls the API.',
  ],
  [
    'errors/transportFailure.ts',
    'It is the ONE `fetch` call in the browser bundle. Every other allowed file ' +
      'below now goes through `fetchWithTransportReport`, because a rejected fetch ' +
      'carries no response to inspect and every wrapper that called `fetch` ' +
      'directly let that rejection escape unreported — which is why the ' +
      '2026-07-09 "CORS error for everyone" login outage left no trace anywhere.',
  ],
  [
    'auth.ts',
    'Login / register / token-exchange run BEFORE a session exists. Routing them ' +
      'through apiRequest would invoke checkUnauthorizedAndRedirect on a failed ' +
      'login and bounce the user off the login page they are standing on.',
  ],
  [
    'passkeys.ts',
    'The SIGN-IN half of the same story as auth.ts, and only that half: ' +
      '/api/auth/passkey/options and /verify are the two calls that run before a ' +
      'session token exists, so apiRequest would redirect a failed passkey attempt ' +
      'off the login page instead of showing "that passkey could not be used". ' +
      'Registration DOES have a session and is already on the typed client ' +
      '(`passkeysApi` in builderforceApi.ts); the rest of this file is WebAuthn ' +
      'ceremony code that makes no request at all.',
  ],
  [
    'publicApi.ts',
    'It is the transport for UNCREDENTIALED server reads (generateMetadata, ' +
      'sitemap, public reference pages). apiClient reads localStorage and ' +
      'document.cookie, neither of which exists server-side; these calls carry no ' +
      'credential and are held in Next\'s data cache. Every public server read ' +
      'goes through here — marketplaceSeo and integrationCatalog included.',
  ],
  [
    'meshPreviewCache.ts',
    'Reads an artifact\'s own output URL (R2/blob/data) to parse its triangles. ' +
      'Not the Builderforce API — attaching our auth headers to a storage or ' +
      'third-party origin would leak the token, and the transport\'s JSON/redirect ' +
      'handling is wrong for an arrayBuffer read that must degrade to [] silently.',
  ],
  [
    'model-provider.ts',
    'HEAD probes against arbitrary model-asset URLs (tokenizer vocab/merges on a ' +
      'third-party host). Not the Builderforce API at all — sending our auth ' +
      'headers to someone else\'s origin would leak the token.',
  ],
  [
    'blogLocale.ts',
    'Reads a translated blog body published as a static asset on THIS APP\'S OWN ' +
      'origin (`/blog-i18n/<locale>/<slug>.md`), not the Builderforce API — there is ' +
      'no credential to attach. It also runs server-side during the post route\'s ' +
      'render, where apiClient\'s browser-only reads (localStorage, cookies) do not ' +
      'apply, and it must degrade to the English body on ANY failure (404, network) ' +
      'rather than raise the transport\'s global error toast for a missing translation.',
  ],
]);

/** `fetch(` that is a real call, not the word inside an identifier or a comment. */
const FETCH_CALL = /(?<![\w.$])fetch\s*\(/;

/**
 * Raw `fetch` sites OUTSIDE `lib/` that are allowed, keyed by path from `src/`.
 * The same rule as ALLOWED: a reason about the code, never about the effort.
 */
const ALLOWED_OUTSIDE_LIB = new Map([
  [
    'app/auth/callback/page.tsx',
    'The OAuth code exchange runs BEFORE a session exists — the auth.ts story: ' +
      'apiRequest would bounce a failed exchange off the page that reports it.',
  ],
  [
    'app/auth/magic-link/page.tsx',
    'Magic-link verification is the other pre-session call; same reason.',
  ],
  [
    'app/docs/[[...path]]/route.ts',
    'A Next route handler proxying the docs site. It is the SERVER forwarding a ' +
      'request to another origin, not the browser calling the API.',
  ],
  [
    'components/ModelApiSamples.tsx',
    'The `fetch(` is inside a code SAMPLE string the screen prints for a person ' +
      'to paste into their own project. Nothing here calls it.',
  ],
]);

/** The one file that may spell the API origin. Every other copy of the literal
 *  had silently dropped the environment override. */
const ORIGIN_LITERAL = 'https://api.builderforce.ai';
const ORIGIN_ALLOWED = new Set(['lib/apiOrigin.ts']);

const CACHE_ALLOWED = new Map([
  ['infrastructure/http/readThrough.ts', 'It is the shared cache implementation.'],
  ['lib/meshPreviewCache.ts', 'Bounded computational geometry memoization, not an API response cache.'],
  ['lib/pendingWork.ts', 'Single-flight for destructive local-draft claims; it stores no HTTP read result.'],
  ['lib/creation/animation/frameDecode.ts', 'A 24-entry LRU of DECODED images (ImageBitmap), not an API response cache: eviction closes the bitmap, which a read-through cache cannot do, and a failed decode is dropped so the next ask retries.'],
  ['lib/browserRuntime/codeScan.worker.ts', 'A bounded (5000-entry) LRU of code-shield scan verdicts keyed by content sha256 + profile, inside the scanner Worker: computational memoization, not an API response cache.'],
  ['lib/workspace/localFileStore.ts', 'The browser-held workspace store (guest apps): an in-memory working copy plus single-flight IndexedDB loading. It stores no HTTP read result.'],
]);
const CACHE_DECLARATION = /^(?:const|let)\s+\w*(?:cache|cached|inflight|inFlight)\w*\s*=/;
const PROMISE_MAP_DECLARATION = /^(?:const|let)\s+\w+\s*=\s*new Map<[^\n;]*Promise</;


const source = path => path.startsWith('frontend/src/') && /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path);
export const transportRule = sourceRule('check:api-transport', ['frontend/src'], source, (file, text, report) => {
  const rel = file.slice('frontend/src/'.length);
  const checkFetch = rel.startsWith('lib/') ? !ALLOWED.has(rel.slice(4)) :
    /^(?:app|components)\//.test(rel) && !ALLOWED_OUTSIDE_LIB.has(rel);
  text.split(/\r?\n/).forEach((line, i) => {
    if (!CACHE_ALLOWED.has(rel) && (CACHE_DECLARATION.test(line) || PROMISE_MAP_DECLARATION.test(line))) {
      report(i + 1, 'Use the shared HTTP read-through cache.');
    }
    if (/^\s*[*]/.test(line)) return;
    const code = line.replace(/(?<!:)\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
    if (checkFetch && FETCH_CALL.test(code)) report(i + 1, 'Use the shared HTTP transport.');
    if (!ORIGIN_ALLOWED.has(rel) && code.includes(ORIGIN_LITERAL)) report(i + 1, 'Use the shared API origin.');
  });
});
