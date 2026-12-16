/**
 * @seanhogg/builderforce-insights/errors — embeddable browser error-capture SDK.
 *
 * Drop-in: `BuilderforceQuality.init({ key, endpoint })` hooks `window.onerror` +
 * `unhandledrejection`, batches captured errors, and ships them to your keyed
 * Quality ingest endpoint in the canonical format. Manual capture via
 * `captureException` / `captureMessage`. Flushes on a timer and on page hide
 * (keepalive request, `sendBeacon` fallback) so nothing is lost on navigation.
 */

import type { CaptureContext, QualityClientOptions } from './types';
import { toEvent } from './core';
import { createErrorQueue, type ErrorQueue } from './delivery';
import { installCanvasPreviewReporter } from './canvasPreview';
import { subscribePageErrors } from '../shared/pageErrors';

export type { CaptureContext, NormalizedErrorEvent, QualityClientOptions, ErrorLevel, StackFrame } from './types';
export {
  installCanvasPreviewReporter, CANVAS_PREVIEW_MESSAGE,
  type CanvasPreviewLevel, type CanvasPreviewMessage, type CanvasPreviewReporterOptions,
} from './canvasPreview';

const DEFAULTS = { maxBatch: 20, flushIntervalMs: 5000, autoCapture: true, framePreview: true };

export class QualityClient {
  private readonly opts: Required<Pick<QualityClientOptions, 'maxBatch' | 'flushIntervalMs' | 'autoCapture' | 'framePreview'>> & QualityClientOptions;
  private readonly queue: ErrorQueue;
  private detach: Array<() => void> = [];

  constructor(options: QualityClientOptions) {
    if (!options.key) throw new Error('builderforce-quality: `key` is required');
    if (!options.endpoint) throw new Error('builderforce-quality: `endpoint` is required');
    this.opts = { ...DEFAULTS, ...options };
    this.queue = createErrorQueue(this.opts, this.opts);
    if (this.opts.autoCapture) this.installBrowserHooks();
    // A framed page is opaque to whatever framed it, so a preview of this page cannot see
    // it throw. This is how it can — a no-op, and not even a listener, when unframed.
    if (this.opts.framePreview) this.detach.push(installCanvasPreviewReporter());
  }

  /** Current page URL, when running in a browser. */
  private currentUrl(): string | null {
    return typeof location !== 'undefined' ? location.href : null;
  }

  /** Capture an Error (or any thrown value). */
  captureException(err: unknown, ctx?: CaptureContext): void {
    this.queue.enqueue(toEvent(err, this.opts, ctx, this.currentUrl()));
  }

  /** Capture a plain message (no Error object). */
  captureMessage(message: string, ctx?: CaptureContext): void {
    this.queue.enqueue(toEvent(new Error(message), this.opts, { level: 'info', ...ctx }, this.currentUrl()));
  }

  /** Send any queued events now. */
  flush(): Promise<void> {
    return this.queue.flush();
  }

  private installBrowserHooks(): void {
    const w = typeof window !== 'undefined' ? window : undefined;
    if (!w) return;

    // `error` + `unhandledrejection` come from the shared hub (one listener pair for the
    // page, however many Insights modules listen); `pagehide` is this client's own.
    this.detach.push(
      subscribePageErrors((e) => this.captureException(e.error, { url: e.filename })),
    );
    const onHide = () => void this.queue.flush(true);
    w.addEventListener('pagehide', onHide);
    this.detach.push(() => w.removeEventListener('pagehide', onHide));
  }

  /** Detach all listeners and stop the flush timer. */
  close(): void {
    this.queue.close();
    for (const d of this.detach) d();
    this.detach = [];
  }
}

// ── Module-level singleton convenience API (the `init()` snippet path) ────────

let singleton: QualityClient | null = null;

/** Initialize the global client. Returns it for advanced use. */
export function init(options: QualityClientOptions): QualityClient {
  singleton?.close();
  singleton = new QualityClient(options);
  return singleton;
}

/** Capture via the global client (no-op + warn if `init` wasn't called). */
export function captureException(err: unknown, ctx?: CaptureContext): void {
  if (!singleton) { warnUninit(); return; }
  singleton.captureException(err, ctx);
}

export function captureMessage(message: string, ctx?: CaptureContext): void {
  if (!singleton) { warnUninit(); return; }
  singleton.captureMessage(message, ctx);
}

export function flush(): Promise<void> {
  return singleton ? singleton.flush() : Promise.resolve();
}

function warnUninit(): void {
  if (typeof console !== 'undefined') console.warn('builderforce-quality: call init({ key, endpoint }) before capturing');
}
