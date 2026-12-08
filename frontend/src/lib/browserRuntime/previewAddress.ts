/**
 * The address the preview's toolbar SHOWS: `<project>-preview.builderforce.ai/<path>`.
 *
 * The in-browser preview really lives at `<key>-preview.builderforce.ai/__bfwc/<session>/…`
 * (each application's own origin, `<key>` an opaque 32-hex hash) or, with per-app origins
 * off, `preview.builderforce.ai/__bfwc/<session>/…`. Neither reads well, so this is a
 * readable name for the same page, not a second address: the real URL stays in the
 * tooltip and behind "Open in a new tab".
 *
 * A URL that is not a relay preview (a container preview, a published site) is shown
 * as it is.
 */
import { slugify } from '@builderforce/creation-canvas-contract';

const RELAY_PATH = /^\/__bfwc\/[^/]+(\/.*)?$/;

/** Longest slug kept, so a prompt-length project name stays an address. */
const SLUG_MAX = 40;

export function previewDisplayAddress(url: string, projectName: string): string {
  let parsed: URL;
  try { parsed = new URL(url); } catch { return url; }
  const match = RELAY_PATH.exec(parsed.pathname);
  if (!match) return url;
  const path = match[1] ?? '/';
  return `${projectSlug(projectName)}-preview.builderforce.ai${path}${parsed.search}`;
}

/** "Build a marketing website for he-man" → "build-a-marketing-website-for-he-man" (the shared slug rule). */
export function projectSlug(name: string): string {
  return slugify(name, { maxLength: SLUG_MAX, fallback: 'app', foldDiacritics: true });
}

/**
 * Open the running app in its own tab — the ONE way both preview toolbars do it.
 *
 * Always without an opener: the preview is AI-written code on the preview origin,
 * and `window.opener` would let it navigate the builder's own tab. Nothing needs
 * the opener either: the tab is answered by the preview origin's service worker
 * through the relay this tab holds (same site, so the same registration). THIS tab must stay
 * open: it is what serves the preview. Opening the new tab backgrounds it and the browser may
 * have stopped the worker, so on a navigation the worker asks this tab to reconnect and waits
 * (up to 15 s) for it; past that the new tab shows a "not running" page with a Retry.
 */
export function openPreviewInTab(url: string): void {
  window.open(url, '_blank', 'noopener,noreferrer');
}
