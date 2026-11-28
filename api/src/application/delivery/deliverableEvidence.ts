/**
 * One deterministic definition of documentation-only delivery.
 *
 * Agent finish gates and Manager review gates must classify the same set of paths;
 * otherwise an agent can finish a plan-only run that the Manager later mistakes for
 * implementation. Paths are repository-relative and may use either slash style.
 */

import { normalizeRelPath } from '@seanhogg/builderforce-code/walk';

export type DeliverableEvidence = 'none' | 'docs_only' | 'implementation' | 'unknown';
type PathKind = 'source' | 'test' | 'configuration' | 'migration' | 'documentation';

const DOCUMENT_EXTENSIONS = new Set([
  '.md', '.mdx', '.rst', '.adoc', '.asciidoc', '.txt',
]);

function pathKind(path: string): PathKind | null {
  const normalized = normalizeRelPath(path).toLowerCase();
  if (!normalized) return null;
  const parts = normalized.split('/');
  const file = parts.at(-1)!;
  const dot = file.lastIndexOf('.');
  if (normalized.startsWith('docs/') || normalized.startsWith('specs/') || (dot >= 0 && DOCUMENT_EXTENSIONS.has(file.slice(dot)))) {
    return 'documentation';
  }
  if (parts.includes('migrations') || parts.includes('transactional-migrations')) return 'migration';
  if (parts.some((part) => ['test', 'tests', '__tests__', '__fixtures__'].includes(part))
    || /\.(?:test|spec)\.[^.]+$/.test(file)) return 'test';
  if (/\.(?:jsonc?|toml|ya?ml|ini)$/.test(file) || /(?:^|\.)config\.[^.]+$/.test(file)
    || file === 'dockerfile' || file === '.gitignore' || file.endsWith('.lock')) return 'configuration';
  return 'source';
}

export function isDocumentationPath(path: string): boolean {
  return pathKind(path) === 'documentation';
}

export function summarizeDeliverablePaths(paths: Iterable<string>): {
  kind: Exclude<DeliverableEvidence, 'unknown'>;
  counts: Record<PathKind, number>;
} {
  const counts = { source: 0, test: 0, configuration: 0, migration: 0, documentation: 0 };
  for (const path of paths) {
    const category = pathKind(path);
    if (category) counts[category]++;
  }
  const hasImplementation = counts.source + counts.test + counts.configuration + counts.migration > 0;
  return { kind: hasImplementation ? 'implementation' : counts.documentation ? 'docs_only' : 'none', counts };
}
/** Empty means no recorded deliverable; any non-document path is implementation. */
export function classifyDeliverablePaths(paths: Iterable<string>): Exclude<DeliverableEvidence, 'unknown'> {
  return summarizeDeliverablePaths(paths).kind;
}
