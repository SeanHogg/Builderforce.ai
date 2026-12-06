/**
 * shellAnalyzerExec.ts — the analyzer launcher's host seam (`LauncherExec`) over a TOOL's `ctx`: commands go through the
 * run's shell (`shellRunWithStop`, so Stop ends them), reports are read through `ctx.caps.repoRead`. Used by
 * `analyze_codebase`; the run delta has its own, process-based exec (`clients/vscode/.../nodeAnalyzerExec.ts`).
 *
 * The scratch directory is relative to the repository root and unique per scan, so a stale artifact or a concurrent scan
 * can never be read as this scan's report. Nothing here swallows an error: a failed command or write throws, and the
 * launcher classifies it.
 */

import type { LauncherExec } from './delta/adapters/analyzer.js';
import { shellRunWithStop } from './git-repo-scope.js';
import type { ToolContext } from './tool.js';

/** UTF-8 → base64, so generated JSON (regexes, quotes, `$`) crosses the shell untouched. */
function base64Utf8(text: string): string {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** An argument as one shell word: quoted only when it holds a space (`--call="knip --reporter=json"`). */
const shellWord = (arg: string): string => (/\s/.test(arg) ? `"${arg}"` : arg);

/** A command line from the launcher's argv: a bundled entry keeps its quoted path (`node "<entry>" …`). */
const commandOf = (argv: readonly string[]): string =>
  argv[0] === 'node' && argv.length > 1 ? ['node', `"${argv[1]}"`, ...argv.slice(2).map(shellWord)].join(' ') : argv.map(shellWord).join(' ');

const nodeScript = (script: string): string => `node -e "${script}"`;

export function shellAnalyzerExec(ctx: ToolContext): LauncherExec {
  return {
    async run(argv, opts) {
      // `.` is the repository root, the shell's default directory.
      const cwd = opts.cwd !== '.' ? opts.cwd : undefined;
      const r = await shellRunWithStop(ctx, commandOf(argv), cwd);
      return { started: true, exitCode: r.exitCode ?? null, stdout: r.stdout ?? '', stderr: '' };
    },
    async readText(path) {
      const file = await ctx.caps.repoRead!.readFile(path);
      // A cut-off report is no report: the launcher sees an empty one.
      return file.truncated ? undefined : file.content;
    },
    async writeText(path, text) {
      const dir = path.slice(0, path.lastIndexOf('/'));
      const r = await shellRunWithStop(ctx, nodeScript(`const f=require('fs');f.mkdirSync('${dir}',{recursive:true});f.writeFileSync('${path}',Buffer.from('${base64Utf8(text)}','base64'))`));
      if (!r.ok) throw new Error(`Could not write ${path}`);
    },
    async tempDir() {
      const path = `.builderforce/code-analysis/${crypto.randomUUID()}`;
      const r = await shellRunWithStop(ctx, nodeScript(`require('fs').mkdirSync('${path}',{recursive:true})`));
      if (!r.ok) throw new Error('Could not create the analysis output directory');
      // The per-scan artifacts stay under `.builderforce/code-analysis` (the tool's documented output): nothing to remove.
      return { path, dispose: async () => undefined };
    },
  };
}
