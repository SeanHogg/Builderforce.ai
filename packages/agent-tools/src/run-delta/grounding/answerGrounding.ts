/**
 * ANSWER GROUNDING — the deterministic hallucination check: every file, file:line and `symbol` a
 * run's final answer cites is resolved against the workspace. No model is involved; the data
 * sources are injected (the host reads the files), so this module stays pure for the Worker build.
 *
 * Ported from Universal Code's `src/pipeline/grounding.ts` (its confidence tier is left out).
 * Deliberately NOT merged with `pathCandidates` (`rules/quality/namedPaths.ts`): that one drops
 * line numbers and rejects absolute paths, both of which this check needs.
 */

/** Cap on citations (and on symbols) checked per answer, which bounds the I/O. */
const MAX_CITATIONS = 40;
const MIN_SYMBOL_LENGTH = 4;

/** A file name with an extension, with or without folders, optionally followed by :line, :line-end or :line:col. */
export const CITED_PATH = /(?:^|[\s`'"([*])((?:[A-Za-z]:)?[\\/]?(?:[\w.-]+[\\/])*[\w.-]+\.[A-Za-z0-9]{1,8})(?![A-Za-z0-9_\\/-])(?::(\d+)(?:-(\d+)|:\d+)?)?/g;
const CODE_FENCE = /^ {0,3}(```|~~~)[\s\S]*?(?:^ {0,3}\1|(?![\s\S]))/gm;
const BACKTICKED = /`([^`\n]+)`/g;
const SYMBOL_TOKEN = /^[A-Za-z_$][\w$]*(?:\.[\w$]+)*\(?\)?$/;
const IDENTIFIER_LIKE = /[a-z0-9][A-Z]|_|\./;
/** A backticked "package.json" is a file name, not a symbol. */
const FILE_NAME = /\.(?:ts|tsx|js|mjs|cjs|jsx|json|md|css|scss|html|yml|yaml|toml|xml|txt|log|php|py|cs|ps1|sh|sql|vsix|env|lock)$/i;

export interface Citation { path: string; line?: number; endLine?: number }
export interface GroundingIssue { kind: 'missing-file' | 'line-out-of-range' | 'unknown-symbol'; ref: string; detail: string }
export interface GroundingResult { checked: number; issues: GroundingIssue[] }

export interface GroundingSources {
  /** The absolute paths a cited file can mean (a bare name may match several); empty when it is not in the workspace. */
  resolveFiles(p: string): Promise<string[]>;
  lineCount(abs: string): Promise<number>;
  /** undefined when there is nothing to check against (no repo map yet). */
  symbolKnown(name: string): boolean | undefined;
  /** Brings the symbol index up to date with files edited since it was built, so names this run added resolve. */
  refreshSymbols?(): Promise<void>;
  /** Identifiers on lines the uncommitted diff removed; a cited name found only there was deleted, not invented. */
  removedSymbols?(): Promise<ReadonlySet<string>>;
}

export interface GroundingOptions { checkSymbols: boolean; checkBarePaths: boolean; touched: ReadonlySet<string> }

const slashes = (p: string) => p.replace(/\\/g, '/');

export function citedPaths(text: string): Citation[] {
  const found = new Map<string, Citation>();
  for (const match of text.matchAll(CITED_PATH)) {
    const citation: Citation = { path: slashes(match[1] ?? '') };
    // Without a folder, only a source file name with a line is a citation ("Node.js" and "host.com:80" are not).
    if (!citation.path.includes('/') && !(match[2] && FILE_NAME.test(citation.path))) continue;
    if (match[2]) citation.line = Number(match[2]);
    if (match[3]) citation.endLine = Number(match[3]);
    found.set(refOf(citation), citation);
    if (found.size === MAX_CITATIONS) break;
  }
  return [...found.values()];
}

/** Identifier-like names in backticks, outside code fences (plans propose new names there). */
export function citedSymbols(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.replace(CODE_FENCE, '').matchAll(BACKTICKED)) {
    const token = (match[1] ?? '').trim();
    if (!SYMBOL_TOKEN.test(token)) continue;
    const bare = token.replace(/\(?\)?$/, '');
    if (bare.length < MIN_SYMBOL_LENGTH || !IDENTIFIER_LIKE.test(bare) || FILE_NAME.test(bare)) continue;
    found.add(bare.slice(bare.lastIndexOf('.') + 1));
    if (found.size === MAX_CITATIONS) break;
  }
  return [...found];
}

export async function checkGrounding(text: string, sources: GroundingSources, opts: GroundingOptions): Promise<GroundingResult> {
  const citations = citedPaths(text);
  const paths = [...new Set(citations.map((c) => c.path))];
  const resolved = new Map(await Promise.all(paths.map(async (p) => [p, await sources.resolveFiles(p)] as const)));
  const numbered = [...new Set(citations.filter((c) => c.line !== undefined).flatMap((c) => resolved.get(c.path) ?? []))];
  const lengths = new Map(await Promise.all(numbered.map(async (abs) => [abs, await sources.lineCount(abs)] as const)));
  const touched = [...opts.touched].map(slashes);
  const wasTouched = (p: string) => touched.some((t) => t === p || t.endsWith(`/${p.replace(/^\.\//, '')}`));

  const issues: GroundingIssue[] = [];
  let checked = citations.length;
  for (const citation of citations) {
    const candidates = resolved.get(citation.path) ?? [];
    if (!candidates.length) {
      if ((citation.line !== undefined || opts.checkBarePaths) && !wasTouched(citation.path)) {
        issues.push({ kind: 'missing-file', ref: refOf(citation), detail: 'file not found in the workspace' });
      }
      continue;
    }
    const { line, endLine = line } = citation;
    if (line === undefined || endLine === undefined) continue;
    // An ambiguous name is accepted when the longest file it can mean has the lines.
    const length = Math.max(...candidates.map((abs) => lengths.get(abs) ?? 0));
    if (line < 1 || endLine < line || endLine > length) {
      issues.push({ kind: 'line-out-of-range', ref: refOf(citation), detail: `the file has ${length} lines` });
    }
  }
  const unknown: string[] = [];
  for (const name of opts.checkSymbols ? citedSymbols(text) : []) {
    const known = sources.symbolKnown(name);
    if (known === undefined) continue;
    checked++;
    if (!known) unknown.push(name);
  }
  if (unknown.length && sources.refreshSymbols) await sources.refreshSymbols();
  const stillUnknown = sources.refreshSymbols ? unknown.filter((n) => !sources.symbolKnown(n)) : unknown;
  const removed = stillUnknown.length ? await sources.removedSymbols?.() : undefined;
  for (const name of stillUnknown.filter((n) => !removed?.has(n))) {
    issues.push({ kind: 'unknown-symbol', ref: name, detail: 'not declared, used or quoted anywhere in the repo map' });
  }
  return { checked, issues };
}

/** At most this many issues are quoted back to the model in one repair turn. */
export const MAX_GROUNDING_ISSUES_QUOTED = 10;

/** The repair-turn text for a grounding result; null when every reference resolved. Model-facing, never shown in the UI. */
export function groundingFixPrompt(r: GroundingResult): string | null {
  if (!r.issues.length) return null;
  const lines = r.issues.slice(0, MAX_GROUNDING_ISSUES_QUOTED).map((i) => `- ${i.ref}: ${i.detail}`);
  return ['Your answer cites references that do not resolve in the workspace. Correct or remove them; do not change code for this.', ...lines].join('\n');
}

function refOf(c: Citation): string {
  if (c.line === undefined) return c.path;
  return `${c.path}:${c.line}${c.endLine === undefined ? '' : `-${c.endLine}`}`;
}
