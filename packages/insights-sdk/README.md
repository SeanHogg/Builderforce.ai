# `@seanhogg/builderforce-insights`

One package for everything Builderforce.ai embeds in your product to **measure** it:

| Subpath | What it is | Replaces |
| --- | --- | --- |
| [`/errors`](#errors--seanhoggbuilderforce-insightserrors) | Browser error capture for the Product Quality pillar | `@seanhogg/builderforce-quality` |
| [`/server`](#server--seanhoggbuilderforce-insightsserver) | The same capture for Node, workers and CLIs | `@seanhogg/builderforce-quality/server` |
| [`/replay`](#replay--seanhoggbuilderforce-insightsreplay) | Session replay for Insights (PRD 33) | `@seanhogg/builderforce-replay` |
| [`/feedback`](#feedback--seanhoggbuilderforce-insightsfeedback) | Product-feedback widget | `@seanhogg/builderforce-feedback` |

The root (`.`) exports shared **types only** and imports nothing that pulls in rrweb, so an
errors-only (or feedback-only) install never bundles the recorder.

## Where this fits
Part of BuilderForce's **Idea → Make → Run → Measure → Reach** method ([definitions](../../docs/specs/README.md)). This package serves **Measure**: errors, sessions and on-page feedback flow back into Builderforce so you can tell whether the product is working.

## What the modules share

- **One listener pair.** `error` and `unhandledrejection` are registered once per page
  (`src/shared/pageErrors.ts`), however many modules listen; the last one out removes them.
- **One stack reader** (`src/shared/stack.ts`): frames for the error client, first frame and
  fingerprint for replay.
- **One delivery path** (`src/shared/transport.ts` over `@builderforce/write-outbox`): ordered
  queueing, JSON POST with `keepalive`, retry with backoff on 5xx / network failure, `429`
  `Retry-After` honoured.
- **One endpoint rule** (`src/shared/endpoint.ts`): the default API base and trailing-slash
  handling.

## errors — `@seanhogg/builderforce-insights/errors`

Capture browser errors and ship them to your keyed ingest endpoint in the canonical format —
they appear, grouped by fingerprint, in your Quality dashboard, ready for a one-click agent
fix. Create a source under **Quality → Sources** in Builderforce to mint an ingest key
(`bfq_…`) and get your endpoint.

Script tag:

```html
<script src="https://unpkg.com/@seanhogg/builderforce-insights/dist/errors.global.js"></script>
<script>
  BuilderforceQuality.init({
    key: 'bfq_xxx',
    endpoint: 'https://api.builderforce.ai/api/quality-ingest',
    release: '1.4.0',
    environment: 'production',
  });
</script>
```

`window.onerror` and `unhandledrejection` are captured automatically. Capture manually with
`BuilderforceQuality.captureException(err)` / `captureMessage('…')`.

Bundler:

```ts
import { init, captureException } from '@seanhogg/builderforce-insights/errors';

init({ key: 'bfq_xxx', endpoint: 'https://api.builderforce.ai/api/quality-ingest' });

try { risky(); } catch (e) { captureException(e, { tags: { area: 'checkout' } }); }
```

Events are batched (`maxBatch`, default 20; `flushIntervalMs`, default 5 s) and sent through the
write outbox. A batch the ingest could not take is retried with backoff, not dropped; on page
hide the queue is flushed with a `keepalive` request (`sendBeacon` as the fallback).

### Canvas preview reporting

A page inside an iframe is opaque to whatever framed it: the embedder cannot read your
`console`, cannot receive your error events and cannot see your failed requests. So a
[Builderforce Creation Canvas](https://builderforce.ai) preview of your site can look
perfectly fine while the page is throwing on every load.

`init()` fixes that for your own pages, on by default and **only when the page is
framed** — an ordinary page pays nothing, not even a listener:

```ts
init({ key: 'bfq_xxx', endpoint: 'https://api.builderforce.ai/api/quality-ingest' });
// framePreview: false to opt out; installCanvasPreviewReporter() to use it on its own.
```

Framed, the page posts each console line, thrown error, subresource that failed to load
and request that failed or returned 4xx/5xx to the framing document, and the canvas shows
them under the preview. Only a level, a truncated line of text and a millisecond offset
are posted — never page content, request bodies or headers, because the document that
framed you may be anyone's.

### Other sources

Any source works: point an **OpenTelemetry** OTLP/HTTP exporter at
`<endpoint>/otlp` (it appends `/v1/logs` and `/v1/traces`), or configure a
**Sentry / PostHog / LogRocket** webhook against the source's webhook URL — the
server translates each into the same canonical format.

## server — `@seanhogg/builderforce-insights/server`

Node / server / compiled-code entry: the same canonical contract without the DOM hooks, one
awaited POST per report.

```ts
import { createServerCapture } from '@seanhogg/builderforce-insights/server';

const quality = createServerCapture({
  key: 'bfq_xxx',
  endpoint: 'https://api.builderforce.ai/api/quality-ingest',
  environment: 'production',
});

try { await work(); } catch (e) { await quality.captureException(e); }
```

## replay — `@seanhogg/builderforce-insights/replay`

Session replay for Builderforce.ai Insights (PRD 33). One loader, one recorder, one public API.

Paste into `<head>`:

```html
<script async src="https://cdn.builderforce.ai/replay/v1/loader.js" data-site="bfr_YOUR_SITE_KEY"></script>
```

or from npm (it injects the same loader, so the recorder updates without a reinstall):

```ts
import { startReplay } from '@seanhogg/builderforce-insights/replay';
startReplay({ site: 'bfr_YOUR_SITE_KEY' });
```

Optional tag attributes: `data-release` (your release name; otherwise the
recorder fingerprints the page's hashed assets), `data-variant` (A/B label),
`data-api` (API origin override).

### What the loader does

1. Installs a queued `window.BFReplay` stub, so page code never breaks.
2. Stops — before any network call — under Do Not Track or Global Privacy Control.
3. Fetches `https://api.builderforce.ai/api/replay-ingest/v1/config?site=…`
   (no credentials). Stops when the site is disabled.
4. When the site requires consent, waits for `BFReplay.consent(true)`.
5. Injects the recorder the config names (`/replay/r/recorder.<hash>.js`).

### `window.BFReplay`

| Call | Effect |
| --- | --- |
| `consent(granted)` | `false` stops recording and ends the visit |
| `event(name)` | custom event (≤80 chars of `[\w .:-]`) |
| `tag(key, value)` | sticky tag (key ≤64, value ≤200, ≤20 keys); keeps the recording. Values that look like an email or a card number are refused |
| `identify(id, traits?)` | only when the site enables identify; traits are a flat string map (≤20 keys) |
| `keep()` | keep this session's recording |
| `stop()` | stop recording and end the visit |
| `version` | recorder version |

### Privacy

- Every input is masked (`maskAllInputs` is hard-coded on). Password and
  payment-card (`autocomplete="cc-*"`) fields are never captured.
- `data-bf-mask` masks text (all text when the site sets "mask all text");
  `data-bf-block` replaces a region with a placeholder.
- Canvas frames only when the site enables canvas recording (2 fps, JPEG 0.4).

### Recording

Every session sends marks (pages, clicks with grid cells, rage, dead clicks,
quick backs, excessive scrolling, errors, custom events, scroll depth, Core
Web Vitals) so counts are exact. Full recordings are kept for a head sample
(`keepRate`) or when something happens: frustration, an error, a sign-up /
purchase / checkout, a tag or `keep()`. Until then the recorder holds the last
60 s in memory, so a kept recording includes the moments before the trigger.

Chunks go to `/api/replay-ingest/v1/chunks` every 5 s while visible and on
pagehide (`keepalive`), gzip-compressed when the browser supports
`CompressionStream`.

Ids: `bf_visitor_id` / `bf_visit_id` on builderforce.ai (shared with the
product's visitor journey), `bfr_visitor_id` / `bfr_visit_id` elsewhere. A
visit rotates after 30 minutes idle.

## feedback — `@seanhogg/builderforce-insights/feedback`

Drops a small tab onto the edge of any page. Clicking it slides out a panel that files a
feature request, bug report or idea straight into a Builderforce project's backlog.

Script tag (no build step):

```html
<script src="https://unpkg.com/@seanhogg/builderforce-insights/dist/feedback.global.js"></script>
<script>
  BuilderforceFeedback.init({ key: 'bff_your_ingest_key' });
</script>
```

Or as a module:

```bash
npm install @seanhogg/builderforce-insights
```

```ts
import { init } from '@seanhogg/builderforce-insights/feedback';

init({ key: process.env.FEEDBACK_KEY!, appVersion: '2026.7.19' });
```

Get the ingest key from **Quality → Feedback** in Builderforce, with the project selected.
It is shown once, at creation.

### Options

| Option | Default | Description |
| --- | --- | --- |
| `key` | *(required)* | The project's ingest key (`bff_…`). |
| `endpoint` | `https://api.builderforce.ai/api/feedback-ingest` | Ingest base for self-hosted deployments. |
| `side` | `'right'` | Which edge the tab docks to. |
| `accent` | `'#f4726e'` | Accent colour for the tab and submit button. |
| `theme` | `'auto'` | `'light'`, `'dark'`, or follow the page's `prefers-color-scheme`. |
| `kinds` | all four | Subset of `feature` \| `bug` \| `idea` \| `other`. |
| `collectEmail` | `true` | Ask for an email so the team can follow up. |
| `appVersion` | — | Release recorded against each request. |
| `context` | — | Extra structured context attached to every submission. |
| `labels` | English | Override any visible string (see `FeedbackLabels`). |
| `showTab` | `true` | Set `false` to drive the panel yourself via `open()`. |
| `onSubmit` | — | Called with `{ submissionId, deduped }` once accepted. |

### Driving it yourself

```ts
init({ key: 'bff_…', showTab: false });

document.querySelector('#help-menu-feedback')
  .addEventListener('click', () => BuilderforceFeedback.open());
```

`open()`, `close()` and `destroy()` are exported alongside `init`.

### What happens to a submission

Each request opens a ticket in the project's backlog marked as an **external request**.
Those tickets are hard-gated: no agent can pick one up — autonomously or via Run now —
until a human approves it in the feedback triage queue. Approving is the only thing that
makes the ticket executable, so nothing gets built because a stranger asked for it.

Duplicate submissions (same kind, title and body) collapse onto the existing request
rather than opening a second ticket, and each collector enforces a rolling 24-hour
submission ceiling.

Everything renders inside a shadow root with its own reset, so the widget can neither
inherit nor leak page styles. No dependencies, no framework, works on any page.

## Migrating

| Before | After |
| --- | --- |
| `@seanhogg/builderforce-quality` | `@seanhogg/builderforce-insights/errors` |
| `@seanhogg/builderforce-quality/server` | `@seanhogg/builderforce-insights/server` |
| `@seanhogg/builderforce-replay` | `@seanhogg/builderforce-insights/replay` |
| `@seanhogg/builderforce-feedback` | `@seanhogg/builderforce-insights/feedback` |

Options, globals (`BuilderforceQuality`, `BuilderforceFeedback`, `window.BFReplay`) and wire
formats are unchanged. The CDN snippet URLs are unchanged.

## Build

`npm run build` writes the npm files to `dist/` and the CDN layout to `dist/assets/`:

```
replay/v1/loader.js            loader (≤ 2 KB gzip)
replay/r/recorder.<hash>.js    recorder incl. rrweb (≤ 80 KB gzip), immutable
replay/r/THIRD_PARTY_NOTICES.<hash>.txt   licences of the third-party code in the recorder and player, immutable
replay/manifest.json           { "latest": { "version", "url", "hash", "builtAt" } }
embed/v1.js                    unified embed rail (boots replay from data-site)
```

`npm run size` checks the layout and the gzip budgets. The release workflow's
`publish-cdn` job uploads it with `.github/scripts/cdn-publish.sh` (manifest
last); see `infra/cdn/README.md`.

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code. Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
