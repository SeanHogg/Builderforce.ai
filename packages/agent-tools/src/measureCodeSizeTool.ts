/**
 * measureCodeSizeTool.ts — `measure_code_size`: a DETERMINISTIC tool (no model call) that measures the git-tracked code
 * in a scope: production code lines (non-blank, non-comment), test lines, god files, the largest files and a per
 * top-folder breakdown. The counting is `measureCodeSize` over a port backed by the call's shell (git) and repo-read.
 * Read-only.
 */

import { GIT, gitText } from './knowledge/workspaceFingerprint.js';
import { DEFAULT_MEASURE_MAX_FILES, HARD_MEASURE_MAX_FILES, measureCodeSize, type CodeSizePort } from './measureCodeSize.js';
import { defineTool, type ToolContext } from './tool.js';

/** The port over one tool call: `git ls-files` through the shell, files through the repo-read capability. */
export function codeSizePortOf(ctx: Pick<ToolContext, 'caps' | 'signal'>): CodeSizePort {
  const read = ctx.caps.repoRead!;
  return {
    listTracked: async (scope) => {
      const out = await gitText(ctx, `${GIT} ls-files -z -- ${scope}`);
      return out === null ? null : out.split('\0');
    },
    read: async (path) => {
      const r = await read.readFile(path);
      return r.ok && typeof r.content === 'string' ? r.content : undefined;
    },
    head: async () => (await gitText(ctx, `${GIT} rev-parse HEAD`)) || null,
    ...(ctx.signal ? { signal: ctx.signal } : {}),
  };
}

export const measureCodeSizeTool = defineTool({
  name: 'measure_code_size',
  workspace: { adapter: 'size', batch: 'auto' },
  description: 'Measure the size of the code deterministically (no model call): production code lines (non-blank, non-comment), test code lines, files over 400 lines (god files), the largest files and a per top-folder breakdown, over the git-tracked files in a scope. Use it to show a before/after reduction. Returns { summary, commit, scope, truncated, skipped }.',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'Relative directory to measure; defaults to the repository root.' },
      maxFiles: { type: 'number', description: `Most measured files to read (default ${DEFAULT_MEASURE_MAX_FILES}, at most ${HARD_MEASURE_MAX_FILES}).` },
    },
  },
  requires: ['shell', 'repo.read'],
  async execute(args, ctx) {
    const scope = typeof args.path === 'string' ? args.path : '.';
    const maxFiles = typeof args.maxFiles === 'number' && Number.isFinite(args.maxFiles) ? Math.floor(args.maxFiles) : undefined;
    // Spread: an interface has no implicit index signature, `ToolResult.data` is a `Record<string, unknown>`.
    const measured = await measureCodeSize(codeSizePortOf(ctx), { scope, ...(maxFiles === undefined ? {} : { maxFiles }) });
    return { data: { ...measured } };
  },
});
