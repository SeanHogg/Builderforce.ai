# Builderforce Insights

Capture browser and server errors, replay browser sessions, or collect feedback from your product in [Builderforce](https://builderforce.ai). Each feature has its own import and setup. You can start with a single error report.

```sh
npm install @seanhogg/builderforce-insights
```

The package supports ES modules, CommonJS and TypeScript. Use Node.js 18 or later for server examples. The package root exports shared types only. Importing the error client or feedback widget does not start or bundle the replay recorder.

## Choose a key

Choose your project in Builderforce. Use only the key for the feature you're setting up.

| Import after `@seanhogg/builderforce-insights` | Where to get the key |
| --- | --- |
| `/errors` for a browser or `/server` for a backend | In [Quality](https://builderforce.ai/quality), create an error collector. Copy the `bfq_` ingest key and the `endpoint` from its installation snippet. |
| `/replay` for an external website | Register the site and its allowed origins in the replay setup. Copy the public `bfr_` site key from the npm snippet. Builderforce-hosted sites with automatic injection already have a loader. |
| `/feedback` for a browser | In **Quality → Feedback**, create a collector for the selected project. Save the `bff_` ingest key when it appears. The setup screen shows the full key only at creation. |

Browser code is visible to visitors. Use the supplied ingest or site key and keep account tokens, webhook secrets and other private credentials out of your bundle. Replace the example keys before running the snippets.

## Send your first browser report

Run this once in your browser entry point on a test page. The example sends one message. It disables automatic error collection and reporting to a parent frame.

```js
import { init } from '@seanhogg/builderforce-insights/errors';

const quality = init({
  key: 'bfq_YOUR_INGEST_KEY',
  endpoint: 'https://api.builderforce.ai/api/quality-ingest',
  environment: 'staging',
  autoCapture: false,
  framePreview: false,
});

quality.captureMessage('Insights setup check', { tags: { area: 'checkout' } });
quality.flush().finally(() => quality.close());
```

Check the browser's Network panel for a successful POST to `/api/quality-ingest/events`, then look for **Insights setup check** in Quality. Use the endpoint from your collector if it differs from the example. The client appends `/events` itself. A completed `flush()` alone does not confirm that the report arrived.

### Keep capturing errors

Replace the test code with a single initialization at startup. By default the browser client listens for uncaught errors and unhandled promise rejections. Report handled errors with `captureException(error, { tags: { area: 'checkout' } })` and plain text with `captureMessage(message)`. Both functions are available on the client and as named exports from `/errors`.

```js
import { init } from '@seanhogg/builderforce-insights/errors';

const quality = init({
  key: 'bfq_YOUR_INGEST_KEY',
  endpoint: 'https://api.builderforce.ai/api/quality-ingest',
  release: '1.4.0',
  environment: 'production',
  framePreview: false,
});
```

- The client sends batches of up to 20 events (`maxBatch`) or flushes after five seconds (`flushIntervalMs`). It retries transient failures with backoff and respects throttling. It attempts a final send on page hide using keepalive or a beacon. The queue is bounded and delivery can fail.
- Call `await quality.flush()` before `quality.close()` when tearing down the client. Calling `init()` again replaces the previous client.
- Reports can include the page URL, error text, stack frames and tags. Keep sensitive data out of these fields. For manual reports you can pass a sanitized `url` in the capture context.
- **Framed pages** have preview reporting enabled by default. Any parent frame can receive console output, errors, failed resource URLs and the method and URL of every `fetch` call, including successful requests. Query strings can be visible. Use `framePreview: false` to opt out, independently of `autoCapture`. The separate `installCanvasPreviewReporter()` export enables preview reporting on its own.

## Report a server error

Run this as an ES module in Node.js 18+ with `BF_QUALITY_KEY` set to your collector key. Servers, workers and command-line tools can report caught exceptions explicitly. The server client installs no browser listeners. It sends one request per call and resolves to `false` on delivery failure.

```js
import { createServerCapture } from '@seanhogg/builderforce-insights/server';

const errors = createServerCapture({
  key: process.env.BF_QUALITY_KEY,
  endpoint: 'https://api.builderforce.ai/api/quality-ingest',
  environment: 'staging',
});

const sent = await errors.captureException(new Error('Server setup check'));
if (!sent) console.warn('Insights report could not be delivered');
```

Await `captureMessage()` or `captureException()` before the process exits. Quality also supports OTLP/HTTP at the collector's `/otlp` base and integrations such as Sentry, PostHog and LogRocket. Use the URLs in your collector settings for those integrations.

## Add session replay

```js
import { startReplay } from '@seanhogg/builderforce-insights/replay';

startReplay({ site: 'bfr_YOUR_SITE_KEY', release: '1.4.0' });
```

Call this in the browser when your consent policy allows the loader to run. It inserts an asynchronous CDN script once per page. The recorder version comes from the site configuration and can change independently of your npm version. `startReplay()` returns immediately and does nothing during server rendering.

### Consent and privacy

The browser downloads the loader first. The loader checks Do Not Track and Global Privacy Control before requesting the site configuration. It skips the recorder when either signal is active, the site is disabled or configuration fails. If no network requests are permitted before opt-in, defer `startReplay()` itself.

1. Wait for opt-in before calling `startReplay()` or inserting the script tag. Leave replay unloaded if the visitor declines. A queued `consent(false)` can stop the recorder even if followed by `consent(true)`.
2. If the site requires consent, call `window.BFReplay.consent(true)` once the loader installs `window.BFReplay` and consent is still valid. The script's `load` handler is a suitable time. An immediate call after `startReplay()` can be too early.
3. On withdrawal, call `window.BFReplay.consent(false)`. Both this call and `stop()` end active recording and attempt a final upload of pending data. Previously sent data remains. The API then ignores further calls on that page. If the visitor opts in again, reload the page to restart replay.

Replay consent controls only replay. Gate error capture and feedback separately.

The recorder masks input values. It blanks values in password inputs and fields whose `autocomplete` starts with `cc-`. The elements themselves and other page text may still appear. Mark sensitive content before recording begins and check the result on a test page.

```html
<span data-bf-mask>Private account name</span>
<section data-bf-block>Private account details</section>
```

`data-bf-mask` masks text. `data-bf-block` replaces a region with a placeholder. Site settings can mask all text or enable canvas capture (two frames per second). Review URLs, canvas content, tags, error messages and custom identifiers separately.

### What gets recorded

The recorder sends activity summaries such as page views, clicks, scroll depth, errors and Web Vitals. Full recordings depend on sampling (`keepRate`) and triggers such as an error, frustration, a tag or a manual request. Before a trigger, the recorder buffers up to two snapshot segments in memory. It requests snapshots at 60-second intervals, so a recording can include more than a minute of earlier activity. Seeing activity without a full recording is expected.

Chunks are sent to `/api/replay-ingest/v1/chunks` every five seconds while visible and on page hide, with gzip when available. The recorder uses visitor and visit IDs (`bfr_visitor_id`, `bfr_visit_id` on external sites and `bf_visitor_id`, `bf_visit_id` on builderforce.ai). A visit rotates after 30 minutes of inactivity.

| `window.BFReplay` member | Effect |
| --- | --- |
| `consent(granted)` | Pass the visitor's consent decision. |
| `event(name)` | Record a custom event. Use 1–80 letters, digits, spaces or `_ . : -`. |
| `tag(key, value)` | Keep the recording and attach a tag. Up to 20 keys, 64 characters per key and 200 per value. The client rejects some email-like and card-like values. |
| `identify(id, traits?)` | When enabled for the site, attach an ID and up to 20 string traits. Use an opaque ID and omit private data. |
| `keep()` | Request retention of the current recording. |
| `stop()` | Stop recording and end the visit. |
| `version` | Read the recorder version. The initial stub reports `loader`. |

## Collect feedback

After the page body is available, mount a feedback tab. This example disables the optional email field.

```js
import { init } from '@seanhogg/builderforce-insights/feedback';

init({
  key: 'bff_YOUR_INGEST_KEY',
  collectEmail: false,
  appVersion: '1.4.0',
  onSubmit({ submissionId }) {
    console.log('Feedback received', submissionId);
  },
});
```

Submissions include the page URL, form contents and any supplied context. Avoid mounting the widget on pages with private information in the URL. The project team reviews submissions in **Quality → Feedback**. Collector settings control whether submissions also create tasks. Duplicate requests can be grouped and the collector can limit submissions.

| Option | Default | Purpose |
| --- | --- | --- |
| `key` | Required | Project feedback key. |
| `endpoint` | `https://api.builderforce.ai/api/feedback-ingest` | Base URL for submissions. |
| `side` | `right` | Dock on the left or right edge. |
| `accent` | `#f4726e` | Tab and submit button colour. |
| `theme` | `auto` | Follow the page preference or choose `light` or `dark`. |
| `kinds` | All four | Offer a subset of `feature`, `bug`, `idea` and `other`. |
| `collectEmail` | `true` | Ask for an optional contact address. |
| `appVersion`, `context` | Omitted | Attach a release and additional structured data. |
| `labels` | English | Override visible strings with `FeedbackLabels`. |
| `showTab` | `true` | Set to `false` for a custom trigger. |
| `onSubmit` | Omitted | Receive `{ submissionId, deduped }` on acceptance. |

To use your own button, import `open` from `/feedback` and pass it to the button's click listener. `close()` hides the panel. `destroy()` removes the widget. Repeating `init()` replaces the previous instance.

## Use script tags without a bundler

Choose the tags you need. Use one installation method per feature. Load the feedback widget after the page body is available.

```html
<script src="https://unpkg.com/@seanhogg/builderforce-insights@2026.11.33/dist/errors.global.js"></script>
<script>
  BuilderforceQuality.init({
    key: 'bfq_YOUR_INGEST_KEY',
    endpoint: 'https://api.builderforce.ai/api/quality-ingest',
    framePreview: false,
  });
</script>

<script async src="https://cdn.builderforce.ai/replay/v1/loader.js" data-site="bfr_YOUR_SITE_KEY"></script>

<script src="https://unpkg.com/@seanhogg/builderforce-insights@2026.11.33/dist/feedback.global.js"></script>
<script>
  BuilderforceFeedback.init({ key: 'bff_YOUR_INGEST_KEY', collectEmail: false });
</script>
```

The replay tag accepts `data-release`, `data-variant` and `data-api`. The npm equivalents are `release`, `variant` and `api`. Without a release name the recorder can fingerprint hashed page assets. Check that your content security policy allows the scripts you selected and connections to the API.

## Migrate from the individual packages

Replace the old import with its corresponding subpath. The browser globals remain `BuilderforceQuality`, `BuilderforceFeedback` and `window.BFReplay`. Existing replay CDN snippets can stay in place.

| Before | After |
| --- | --- |
| `@seanhogg/builderforce-quality` | `@seanhogg/builderforce-insights/errors` |
| `@seanhogg/builderforce-quality/server` | `@seanhogg/builderforce-insights/server` |
| `@seanhogg/builderforce-replay` | `@seanhogg/builderforce-insights/replay` |
| `@seanhogg/builderforce-feedback` | `@seanhogg/builderforce-insights/feedback` |

## Source and licensing

The [SDK source](https://github.com/SeanHogg/Builderforce.ai/tree/main/packages/insights-sdk) includes the shared page listeners, stack parsing, delivery code and endpoint handling. From the package directory in a source checkout, `npm run build` writes the npm bundles to `dist/` and the loader, hashed recorder, third-party notices, manifest and embed script to `dist/assets/`. `npm run size` checks the layout and gzip budgets (2 KB for the loader and 80 KB for the recorder). See the [CDN deployment guide](https://github.com/SeanHogg/Builderforce.ai/blob/main/infra/cdn/README.md).

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](https://github.com/SeanHogg/Builderforce.ai/blob/main/packages/insights-sdk/LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](https://github.com/SeanHogg/Builderforce.ai/blob/main/packages/insights-sdk/NOTICE.md) has the wording to paste, and says where work by others is credited.

The package also includes [third-party notices](https://github.com/SeanHogg/Builderforce.ai/blob/main/packages/insights-sdk/THIRD_PARTY_NOTICES).
