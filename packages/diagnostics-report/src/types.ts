/**
 * The shapes every diagnostics report shares: the provenance block, and the ONE section
 * type each surface contributes (a report is `diagnosticsReport(context, sections)`).
 */

/** Which install produced the report. `web` is the site, `vsix` the editor
 *  extension, `rovr` the Chrome extension. */
export type DiagnosticsHost = 'web' | 'vsix' | 'rovr';

/** Build + capture provenance every report carries, ABOVE its payload. */
export interface DiagnosticsContext {
  /** Frontend build that rendered this (APP_VERSION). */
  uiVersion?: string | null;
  /** API build that served the data, when the page knows it.
   *  This is also the deploy stamp of the Agent Execution Engine: that engine
   *  (`engine`) has no version of its own and ships inside this API worker. */
  apiVersion?: string | null;
  /** Which install produced the report. */
  host?: DiagnosticsHost | null;
  /** That install's version: the web frontend, the VSIX, or the Chrome extension. */
  hostVersion?: string | null;
  /** Agent Execution Engine. `builderforce-v3`, or `builderforce-v3@<apiVersion>`
   *  when the API deploy stamp is known. That is its version: the engine has no
   *  number of its own and ships inside the API worker. */
  engine?: string | null;
  /** Embedded Brain package that composed an in-page / canvas turn. Not the
   *  cloud engine — canvas turns never leave the browser for that loop. */
  brainVersion?: string | null;
  /** In-browser sandbox (`builderforce-webcontainers`) canvas build commands ran on. */
  runtimeVersion?: string | null;
  /** ISO timestamp of the capture. Passed in rather than read from the clock so every
   *  builder stays pure and testable — and so "now" is one instant for the whole report. */
  capturedAt: string;
  /** Absolute URL of the surface the capture was taken from, when available. */
  sourceUrl?: string | null;
}

/**
 * One labelled group of a report. A surface contributes sections as DATA; the one builder
 * ({@link ./report diagnosticsReport}) renders them, so the words a tab shows and the words
 * the clipboard gets come from the same lines.
 *
 * An absent or empty `title` is a RAW section: its `lines` are placed as they are (the
 * provider wrote its own `-- Heading --` line and any trailing blank line). A titled
 * section renders as a heading line and its lines.
 */
export interface DiagnosticsSection {
  /** Stable id, so a surface can place its own sections among a report's. */
  id: string;
  title?: string;
  lines: string[];
  /** The group holds something a triager should look at first. Rendering ignores it; a tab may use it. */
  attention?: boolean;
}

/**
 * A section that always has a heading (what `diagnosticsSection` builds). The webcontainers package's own
 * `DiagnosticsSection` (`{ id, title: string, lines }`) requires a title, so a section handed to it — an
 * `environmentReport` `extra`, `renderDiagnosticsText` — must be a titled one. It extends the one
 * {@link DiagnosticsSection}, so it is accepted wherever that is.
 */
export interface TitledDiagnosticsSection extends DiagnosticsSection {
  title: string;
}
