import * as vscode from 'vscode';
import { realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { toPosixPath } from '@builderforce/code/walk';

interface AuditLocation { path?: string; startLine?: number }
const execFileAsync = promisify(execFile);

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
          ? await vscode.workspace.openTextDocument({ content: (await execFileAsync('git', ['show', `${commit}:${toPosixPath(distance)}`], { cwd: root, maxBuffer: 2_000_000, windowsHide: true })).stdout, language: /\.tsx?$/.test(target) ? 'typescript' : 'javascript' })
          : await vscode.workspace.openTextDocument(vscode.Uri.file(target));
        const editor = await vscode.window.showTextDocument(document, vscode.ViewColumn.One);
        const line = Math.min(document.lineCount - 1, Math.max(0, (Number(location.startLine) || 1) - 1));
        editor.selection = new vscode.Selection(line, 0, line, 0);
        editor.revealRange(new vscode.Range(line, 0, line, 0));
      } catch { void vscode.window.showErrorMessage(vscode.l10n.t('Could not open the selected audit source file.')); }
}
