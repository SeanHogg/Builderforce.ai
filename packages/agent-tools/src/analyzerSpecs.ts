import type { PartitionRegistry } from '@seanhogg/builderforce-memory/knowledge';
import { WORKSPACE_SKIP_DIRS } from '@builderforce/code/walk';
import { toLayerRules } from './knowledge/layerRules.js';
import { ANALYZER_VERSIONS, TYPESCRIPT_PIN } from './analyzerPins.js';
import { ignoredRegex } from './delta/adapters/analyzer.js';

/** The ONE place the analyzer versions are pinned (reported in every analysis record; comparability checks them). */
export { TYPESCRIPT_PIN };
export type AnalyzerName = 'import-graph' | 'jscpd' | 'knip';
export interface AnalyzerSpec {
  name: AnalyzerName;
  version: string;
  /**
   * npm packages the fallback `npm exec` downloads (hosts without bundled analyzers: cloud images, on-prem). Empty for
   * an IN-HOUSE analyzer (the import graph): it has no npm form, so a host that does not bundle it never measures it.
   */
  packages: readonly string[];
  bin: string;
  /** Arguments after the binary; `{scope}` is the directory it analyses. */
  args: string;
  /** The `npm exec` form (undefined for an in-house analyzer). Never used on a host that bundles its analyzers (see {@link setBundledAnalyzers}). */
  command: string | undefined;
}

function spec(name: AnalyzerName, version: string, bin: string, args: string): AnalyzerSpec {
  const packages = [`${name}@${version}`];
  return { name, version, packages, bin, args, command: analyzerCommand({ packages, bin, args }, '.') };
}

/** An analyzer this repository builds (`@builderforce/code`): the host bundles its entry; there is nothing to download. */
function inHouse(name: AnalyzerName, version: string, bin: string, args: string): AnalyzerSpec {
  return { name, version, packages: [], bin, args, command: undefined };
}

/**
 * jscpd's `--ignore` globs: EVERY name of the ONE workspace skip list (`WORKSPACE_SKIP_DIRS`: every ecosystem's dependency, build and
 * VCS folder) plus our own `.builderforce/`. A hand-written short list (node_modules, dist, …) let jscpd read and tokenize every file of
 * `vendor/`, `target/`, `.venv/`, `Pods/`, `.gradle/`, `__pycache__/`: tens of thousands of dependency files per scan (2026-12-13).
 */
export const JSCPD_IGNORE_GLOBS: readonly string[] = [...new Set([...WORKSPACE_SKIP_DIRS, '.builderforce'])].sort().map((dir) => `**/${dir}/**`);

export const ANALYZERS: readonly AnalyzerSpec[] = [
  // The import graph (oxc parser + resolver, no TypeScript compiler API): `@builderforce/code/importGraph/node`'s CLI.
  inHouse('import-graph', ANALYZER_VERSIONS['import-graph'], 'import-graph', '--config=.builderforce/code-analysis/dependencies.json {scope}'),
  spec('jscpd', ANALYZER_VERSIONS.jscpd, 'jscpd', `--silent --reporters=json --min-lines=5 --min-tokens=50 --ignore=${JSCPD_IGNORE_GLOBS.join(',')} --output=.builderforce/code-analysis {scope}`),
  spec('knip', ANALYZER_VERSIONS.knip, 'knip', '--reporter=json --no-progress'),
];

/** The entry script of each analyzer a host bundles (absolute path, forward slashes). */
export type BundledAnalyzerEntries = Partial<Record<AnalyzerName, string>>;
let bundled: BundledAnalyzerEntries | undefined;

/**
 * A host that SHIPS the analyzers (the VSIX, PRD 41 A3) registers their entry scripts once. From then on
 * every analyzer launch on this host is `node <entry> …`; `npm exec` and its download are never used, and
 * an analyzer with no entry (or one that fails to start) is `not_measured` / `analyzer-unavailable`.
 */
export function setBundledAnalyzers(entries: BundledAnalyzerEntries | undefined): void {
  bundled = entries;
}
export function bundledAnalyzers(): BundledAnalyzerEntries | undefined {
  return bundled;
}

/** The launch command for an analyzer over `scope`: the bundled entry when given, else the pinned `npm exec`. */
export function analyzerCommand(a: Pick<AnalyzerSpec, 'packages' | 'bin' | 'args'>, scope: string, entry?: string): string {
  // A replacer function: a scope containing `$&` or `$1` is taken literally, never as a replacement pattern.
  const args = a.args.replace('{scope}', () => scope);
  return entry ? `node "${entry}" ${args}` : `npm exec --yes ${a.packages.map((p) => `--package=${p}`).join(' ')} --call="${a.bin} ${args}"`;
}

const knipSpec = (): AnalyzerSpec => ANALYZERS.find((a) => a.name === 'knip')!;

/** The pinned knip invocation that only REPORTS (JSON on stdout) and changes nothing: what a re-scan and a fix preview read. */
export function knipReportCommand(): string {
  return analyzerCommand(knipSpec(), '.', bundled?.knip);
}

/**
 * The pinned knip invocation that DELETES the project's unused files (`--fix --fix-type files`).
 * Unused exports are never fixed through knip (it removes every unused export of a file at once);
 * that fix is the per-export remover (`removeExportFromSource`, `./node-symbols`).
 */
export function knipRemoveFilesCommand(): string {
  return knipReportCommand().replace('--reporter=json --no-progress', '--fix --fix-type files --allow-remove-files --no-progress');
}

/** npm diagnostics may surround JSON in a shell's combined stdout/stderr stream. */
export function parseAnalyzerJson(text: string): any {
  const start = text.indexOf('{');
  if (start < 0) throw new Error('No JSON report in analyzer output');
  let depth = 0, quoted = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (quoted) { if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; }
    else if (char === '"') quoted = true;
    else if (char === '{') depth++;
    else if (char === '}' && --depth === 0) return JSON.parse(text.slice(start, i + 1));
  }
  throw new Error('Truncated analyzer JSON report');
}

/** The import graph's configuration the runner writes: the exclusions, plus the layer
 *  rules generated from `partitions` (PRD 38 §4.4) when a registry is passed. */
export function importGraphConfig(partitions?: PartitionRegistry): Record<string, unknown> {
  const forbidden = partitions ? toLayerRules(partitions) : [];
  return {
    ...(forbidden.length ? { forbidden } : {}),
    options: { exclude: { path: '(^|/)(node_modules|[.]git|[.]builderforce|dist|out|build)(/|$)' } },
  };
}

/** The import graph's config with the git-ignored folders excluded too (one file universe with the run delta's adapter). */
export function importGraphConfigWith(partitions: PartitionRegistry | undefined, ignored: readonly string[] | undefined): Record<string, unknown> {
  const config = importGraphConfig(partitions);
  const extra = ignoredRegex(ignored);
  if (!extra) return config;
  const options = (config.options ?? {}) as { exclude?: { path?: string } };
  const base = options.exclude?.path;
  return { ...config, options: { ...options, exclude: { ...(options.exclude ?? {}), path: base ? `${base}|${extra}` : extra } } };
}
