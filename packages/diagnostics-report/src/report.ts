/**
 * `diagnosticsReport(context, sections)` — THE builder every pasteable report is rendered by.
 *
 * Each surface (ticket lifecycle, AI Manager, canvas, environment, knowledge graph, …) is a
 * SECTION PROVIDER: it returns {@link DiagnosticsSection}s as data. This renders them, so
 * the banner, the environment block, the blank-line convention, the redaction hook and the
 * budget-aware JSON appendix exist once and no two reports can disagree about them.
 *
 * Layout: `banner` → blank → environment block (when a `context` is given) → blank →
 * sections → JSON appendix (when a `payload` is given). Answer first, evidence second,
 * appendix last, so a report truncated by whatever it is pasted into loses the appendix
 * rather than the diagnosis.
 */
import { jsonAppendix } from './jsonAppendix';
import { environmentLines } from './primitives';
import type { DiagnosticsContext, DiagnosticsSection, TitledDiagnosticsSection } from './types';

/** The payload appended as JSON, with the reduced copy used when the whole report would not fit. */
export interface DiagnosticsPayload {
  data: unknown;
  /** Built only when keeping `data` whole would push the report past the budget. */
  compact: () => unknown;
  /** Said above the reduced copy, so an elision is never silent. */
  note: string;
}

export interface DiagnosticsReportOptions {
  /** The first line (`=== BUILDERFORCE … ===`). Absent ⇒ no banner. */
  banner?: string;
  /** Identity pairs appended to the environment block (a project id, a chat id). */
  environment?: ReadonlyArray<[string, unknown]>;
  /** Raw JSON appendix. Absent ⇒ none. */
  payload?: DiagnosticsPayload;
  /** Applied to every line before it is joined (scrub credentials here). */
  redact?: (line: string) => string;
  /** The lines a TITLED section opens with. Default: a blank line and `## title`. */
  heading?: (title: string) => string[];
  /**
   * A blank line between the last section and the JSON appendix, added AFTER the appendix is
   * sized (the budget measures the body without it). Default false: sections that want the
   * gap end with their own `''`.
   */
  blankBeforePayload?: boolean;
  /** End the text with a newline. Default false. */
  trailingNewline?: boolean;
}

const markdownHeading = (title: string): string[] => ['', `## ${title}`];

/** A section's lines as they appear in the text: its heading (when titled) and its lines. */
export function sectionLines(
  section: DiagnosticsSection,
  heading: (title: string) => string[] = markdownHeading,
): string[] {
  return section.title ? [...heading(section.title), ...section.lines] : [...section.lines];
}

/** The report text. `context` is null for a report that carries no build stamp of its own. */
export function diagnosticsReport(
  context: DiagnosticsContext | null,
  sections: readonly DiagnosticsSection[],
  options: DiagnosticsReportOptions = {},
): string {
  const lines: string[] = [];
  if (options.banner !== undefined) lines.push(options.banner, '');
  if (context) lines.push(...environmentLines(context, options.environment ?? []), '');
  for (const section of sections) lines.push(...sectionLines(section, options.heading));

  // The appendix is sized against the body that precedes it: it is the TOTAL that gets truncated.
  if (options.payload) {
    const body = lines.join('\n');
    const appendix = jsonAppendix(body.length, options.payload.data, options.payload);
    lines.push(...(options.blankBeforePayload ? ['', ...appendix] : appendix));
  }

  const rendered = options.redact ? lines.map(options.redact) : lines;
  return `${rendered.join('\n')}${options.trailingNewline ? '\n' : ''}`;
}

/** A section of `lines`, or of the one `empty` line when there are none (a list that is empty still says so). */
export function diagnosticsSection(
  id: string,
  title: string,
  lines: readonly string[],
  empty: string,
): TitledDiagnosticsSection {
  return { id, title, lines: lines.length > 0 ? [...lines] : [empty] };
}
