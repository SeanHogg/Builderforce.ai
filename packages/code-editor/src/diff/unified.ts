/**
 * Line-based unified diff (over the ONE line diff, `lineDiff.ts`), for putting a run's actual code
 * changes (the "transaction") into a paste-able text report. Reviewers (human or
 * model) read the diff exactly like a PR patch.
 *
 * Produces git-style `-`/`+`/` ` lines with long unchanged runs collapsed to a
 * context marker, so a small edit in a big file stays compact. Falls back to
 * "new content only" when a side is too large to diff cheaply (the panel already
 * truncates very large files upstream).
 */

import { diffOpsOrReplace } from './lineDiff';

const MAX_DIFF_LINES = 1200; // a run report stays paste-able: past this a modified file shows its new content.
const CONTEXT = 3; // unchanged lines of context kept around each change.

export type DiffLine = { tag: ' ' | '-' | '+'; text: string };

/** The edit script as `-`/`+`/` ` tagged lines. */
export function taggedLines(a: string[], b: string[]): DiffLine[] {
  return diffOpsOrReplace(a, b).map((o) => ({
    tag: o.op === 'equal' ? ' ' : o.op === 'add' ? '+' : '-',
    text: o.op === 'add' ? b[o.newIndex!]! : a[o.oldIndex!]!,
  }));
}

/** Collapse runs of >2*CONTEXT unchanged lines into a `@@ … N lines … @@` marker. */
export function collapseContext(lines: DiffLine[]): string[] {
  const changedAt = lines.map((l) => l.tag !== ' ');
  const keep = new Array(lines.length).fill(false);
  for (let i = 0; i < lines.length; i++) {
    if (changedAt[i]) {
      for (let k = Math.max(0, i - CONTEXT); k <= Math.min(lines.length - 1, i + CONTEXT); k++) keep[k] = true;
    }
  }
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (keep[i]) { out.push(lines[i]!.tag + lines[i]!.text); i++; continue; }
    let j = i;
    while (j < lines.length && !keep[j]) j++;
    out.push(`@@ … ${j - i} unchanged line${j - i === 1 ? '' : 's'} … @@`);
    i = j;
  }
  return out;
}

/**
 * A unified diff for one file change. `change` drives created/deleted rendering.
 * Returns a `\`\`\`diff` fenced block ready to drop into a markdown report.
 */
export function unifiedDiff(
  path: string,
  change: 'created' | 'modified' | 'deleted',
  base: string | null,
  current: string | null,
): string {
  const header = `### ${change.toUpperCase()} ${path}`;
  if (change === 'created' || base == null) {
    const body = (current ?? '').split('\n').map((l) => '+' + l).join('\n');
    return `${header}\n\`\`\`diff\n${body}\n\`\`\``;
  }
  if (change === 'deleted' || current == null) {
    const body = (base ?? '').split('\n').map((l) => '-' + l).join('\n');
    return `${header}\n\`\`\`diff\n${body}\n\`\`\``;
  }
  const a = base.split('\n');
  const b = current.split('\n');
  if (a.length + b.length > MAX_DIFF_LINES) {
    // Too large to diff cheaply — show the new content so it's still reviewable.
    return `${header}\n(file too large for an inline diff — new content)\n\`\`\`\n${current}\n\`\`\``;
  }
  const body = collapseContext(taggedLines(a, b)).join('\n');
  return `${header}\n\`\`\`diff\n${body}\n\`\`\``;
}
