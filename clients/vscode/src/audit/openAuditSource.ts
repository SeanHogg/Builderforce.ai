import * as vscode from 'vscode';
import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { toPosixPath } from '@builderforce/code/walk';
import { runGit } from '@builderforce/agent-tools/node-git-history';

interface AuditLocation { path?: string; startLine?: number }

/** `git show <spec>` through the shared, start-gated runner; THROWS (with git's stderr) when git gives nothing. */
async function gitShow(root: string, spec: string): Promise<string> {
  const run = await runGit(root, ['show', spec], { maxBuffer: 2_000_000 });
  if (run.stdout === undefined) throw new Error(`git show failed (${run.failure ?? 'error'}): ${run.stderr ?? ''}`);
  return run.stdout;
}

export async function openAuditSource(location: AuditLocation | undefined, commit?: string) {
  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  if (!workspace || typeof location?.path !== 'string') return;
      try {
        const root = await realpath(workspace);
        const requested = resolve(root, location.path);
        const target = commit ? requested : await realpath(requested);
        const distance = relative(root, target);
        if (isAbsolute(distance) || distance === '..' || distance.startsWith('..\\') || distance.startsWith('../')) return;
        if (commit && !/^[a-f0-9]{40,64}$/i.test(commit)) return;
        const document = commit
          ? await vscode.workspace.openTextDocument({ content: await gitShow(root, `${commit}:${toPosixPath(distance)}`), language: /\.tsx?$/.test(target) ? 'typescript' : 'javascript' })
          : await vscode.workspace.openTextDocument(vscode.Uri.file(target));
        const editor = await vscode.window.showTextDocument(document, vscode.ViewColumn.One);
        const line = Math.min(document.lineCount - 1, Math.max(0, (Number(location.startLine) || 1) - 1));
        editor.selection = new vscode.Selection(line, 0, line, 0);
        editor.revealRange(new vscode.Range(line, 0, line, 0));
      } catch { void vscode.window.showErrorMessage(vscode.l10n.t('Could not open the selected audit source file.')); }
}
