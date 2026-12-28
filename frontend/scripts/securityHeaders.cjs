/**
 * The security header rules `next.config.js` headers() returns after its COOP/COEP rule: the page
 * hardening rule (X-Frame-Options, nosniff, Referrer-Policy and the page CSP) and the dedicated training
 * and notebook workers' own CSP (SEC-G019).
 *
 * Its own module, and pure (no require at all), so a test can read the shipped policy without loading
 * `next.config.js`: that file loads `next-intl/plugin`, whose native file watcher cannot load inside a
 * vitest worker. `src/lib/cspUnsafeEval.test.ts` reads it from here; `public/_headers` carries the
 * production copy of the worker entry and that test holds the two identical.
 */

/**
 * The notebook kernel compiles each cell with `new Function`. The WebContainer
 * training worker runs precompiled code. The notebook kernel used to
 * be a `blob:` worker, and a worker created from a local-scheme URL (blob:, data:) INHERITS
 * its creator's CSP, which is why the whole page carried `'unsafe-eval'`. A dedicated worker
 * loaded from an http(s) URL instead gets the CSP delivered with its OWN script response
 * (CSP3 §4.2.2 "Initialize a global object's CSP list"; MDN "Content-Security-Policy → Workers":
 * "Workers are in general not governed by the content security policy of the document that
 * created them"). So `'unsafe-eval'` is granted only on the notebook path:
 * `default-src 'none'` also refuses every fetch the worker could make. The creating page
 * admits the script itself through its `worker-src 'self'`.
 *
 * Production: Cloudflare's asset layer serves public/ files WITHOUT running the Worker, so
 * the header there comes from `public/_headers` (an identical entry, kept in parity by
 * src/lib/cspUnsafeEval.test.ts). The rule in securityHeaderRules() below covers `next dev`.
 *
 * The BuilderForce WebContainers check worker (`@seanhogg/builderforce-webcontainers/check`,
 * dist/check/worker.js, which also compiles code with `new Function`) DOES run on this
 * origin: siteTools.ts calls `createChecker()`, which builds it with
 * `new Worker(new URL('./worker.js', import.meta.url))`, so webpack emits it as a hashed
 * `/_next/static/…` chunk loaded by URL, not blob. Its CSP is therefore its own response's:
 * in production `/_next/static/*` comes from the asset layer, whose `_headers` sets no CSP
 * on it, so removing `'unsafe-eval'` from the page does not reach it; in `next dev` the page
 * rule below still matches it and keeps `'unsafe-eval'` there. The app runtime's process
 * workers (process-worker.js and friends, which also eval) run on preview.builderforce.ai,
 * the preview relay's origin, under that origin's own headers — never under this CSP.
 */
const TRAINING_WORKER_PATH = '/workers/model-training.js';
const NOTEBOOK_WORKER_PATH = '/workers/notebook-worker.js';
const NOTEBOOK_WORKER_CSP = "default-src 'none'; script-src 'unsafe-eval'";

/**
 * Dev-only `connect-src` additions.
 *
 * It was the single literal `http://localhost:8787`, and a local API on any
 * other port was blocked by CSP with no clue in the failure: the request never
 * leaves the page, so the console says "refused to connect" and the feature
 * (guest chat, the diagnostics catalog, anything through the gateway) just does
 * nothing. `wrangler dev` picks a free port when 8787 is taken, and the api,
 * agent-runtime and worker packages each run one — so pinning one number was
 * always going to be wrong for somebody.
 *
 * Any loopback port and scheme, development only. Production keeps `'self'
 * https: wss:` exactly as before, so this loosens nothing that ships.
 */
function developmentConnectOrigins(isDev) {
  return isDev ? ' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*' : '';
}

/**
 * SEC-G019: the main origin's script-src carries NO `'unsafe-eval'` in production.
 *
 * Only `next dev` keeps it: its webpack dev build evaluates modules through `eval` for
 * source maps and HMR. Google Tag Manager does not need it — the live container has no
 * Custom JavaScript variables (confirmed 2026-12-18), and those are the only GTM feature
 * that evals. `'wasm-unsafe-eval'` stays: WASM compilation is a separate keyword.
 */
function developmentScriptEval(isDev) {
  return isDev ? " 'unsafe-eval'" : '';
}

/**
 * The page hardening rule and the notebook worker rule, in the order headers() returns them.
 * @param {{ isDev: boolean }} options `isDev`: `process.env.NODE_ENV === 'development'` (i.e. `next dev`).
 * @returns {Array<{ source: string; headers: Array<{ key: string; value: string }> }>}
 */
function securityHeaderRules({ isDev }) {
  return [
    {
      // Baseline security hardening (L2): clickjacking protection + a pragmatic
      // CSP. Deliberately EXCLUDES /embed — those routes are framed cross-origin
      // by host apps (BurnRateOS, the VS Code webview) and set their OWN
      // `frame-ancestors` CSP in middleware.ts; adding X-Frame-Options:SAMEORIGIN
      // or frame-ancestors 'self' here would break that framing. /embed keeps the
      // COOP/COEP rule in next.config.js but is left out of this one so middleware stays
      // authoritative for its framing. api/ is excluded as before. The two isolated
      // workers are excluded by their exact filenames (so
      // near-misses like notebook-workerX or notebook-worker.js.map keep the page
      // CSP). Each gets its own CSP, and two CSP headers
      // on one response are both enforced, so the page's would still forbid the
      // eval the worker exists to do.
      source: '/((?!api/|embed|workers/notebook-worker\\.js$|workers/model-training\\.js$).*)',
      headers: [
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        {
          // Pragmatic (non-nonce) CSP: strict enough to block frame-based
          // clickjacking, base-tag hijacking and plugin/object injection, while
          // permissive enough for what the app genuinely loads —
          //   • GTM/GA (script + connect + noscript frame)
          //   • Cloudflare Web Analytics (static.cloudflareinsights.com/beacon.min.js) —
          //     auto-injected by Cloudflare into responses from the deployed Worker,
          //     so it is never in our source and must be allowlisted here or every
          //     page logs a CSP violation. Its RUM POST is covered by `connect-src https:`.
          //   • WASM + blob workers (onnxruntime-web, Monaco, transformers.js, BuilderForce
          //     WebContainers' esbuild-wasm and type-check workers)
          //   • the in-browser app preview — BuilderForce WebContainers' relay and preview
          //     frames on preview.builderforce.ai, covered by `frame-src https:`
          //   • WebRTC/relay sockets (wss:) for meetings, execution steering, live rooms
          //   • cdn.builderforce.ai — the Insights loader/recorder on builderforce.ai
          //     itself and the replay player bundle + stylesheet (PRD 33 D5, D17)
          //   • on-device models (PRD 34): weights from huggingface.co (redirected to
          //     its *.hf.co CDN) and WebLLM's model libraries from
          //     raw.githubusercontent.com are credential-free CORS fetches covered by
          //     `connect-src https:` (and admitted by COEP credentialless); WebLLM and
          //     the WebGPU `bfi` compile them under 'wasm-unsafe-eval'
          // 'unsafe-inline' is required because the app styles via inline
          // style={} and injects inline <script> (theme anti-FOUC, GTM loader);
          // a nonce CSP is impractical across the statically-prerendered shell.
          key: 'Content-Security-Policy',
          value: [
            "default-src 'self'",
            "base-uri 'self'",
            "object-src 'none'",
            "frame-ancestors 'self'",
            // No 'unsafe-eval' outside `next dev` (SEC-G019, see developmentScriptEval).
            `script-src 'self' 'unsafe-inline'${developmentScriptEval(isDev)} 'wasm-unsafe-eval' blob: https://www.googletagmanager.com https://www.google-analytics.com https://ssl.google-analytics.com https://static.cloudflareinsights.com https://cdn.builderforce.ai`,
            // Fonts are system stacks (`--font-sans` in globals.css) plus
            // JetBrains Mono self-hosted by `next/font/google`, so 'self' is
            // the whole font surface — no third-party font origin is loaded.
            // cdn.builderforce.ai serves the replay player's rrweb stylesheet.
            "style-src 'self' 'unsafe-inline' https://cdn.builderforce.ai",
            "font-src 'self' data:",
            "img-src 'self' data: blob: https:",
            "media-src 'self' blob: data: https:",
            "worker-src 'self' blob:",
            "child-src 'self' blob:",
            // `https:` is what lets the Creation Canvas frame an arbitrary web
            // page in a Web page panel — the feature IS "load any page onto the
            // board", so no allowlist can express it. Each frame is sandboxed
            // and cross-origin, so it reads nothing of ours; our own
            // clickjacking protection is `frame-ancestors`, which is unchanged.
            "frame-src 'self' blob: https: https://www.googletagmanager.com",
            `connect-src 'self' https: wss:${developmentConnectOrigins(isDev)}`,
            "manifest-src 'self'",
          ].join('; '),
        },
      ],
    },
    // Mirror the two public/_headers entries that serve the files in production.
    ...[NOTEBOOK_WORKER_PATH, TRAINING_WORKER_PATH].map(source => ({
      source,
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Content-Security-Policy', value: source === NOTEBOOK_WORKER_PATH ? NOTEBOOK_WORKER_CSP : "default-src 'none'" },
      ],
    })),
  ];
}

module.exports = { securityHeaderRules, NOTEBOOK_WORKER_PATH, NOTEBOOK_WORKER_CSP };
