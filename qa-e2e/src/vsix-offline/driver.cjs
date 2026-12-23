// Runs inside VS Code alongside the installed VSIX. Only explicit user
// commands can start a workspace walk. Activation alone must leave it idle.
const vscode = require('vscode');
const fs = require('node:fs');
const path = require('node:path');

exports.activate = async function activate() {
  const { graphCommand } = require('./package.json');
  try {
    await vscode.commands.executeCommand('builderforce.rescanCodebase');
    const folder = vscode.workspace.workspaceFolders[0].uri.fsPath;
    const map = fs.readFileSync(path.join(folder, '.builderforce', 'project-map.md'), 'utf8');
    if (!map.includes('src-ts')) throw new Error('Missing fixture in workspace map');
    // The workspace map alone contains no reviewed graph. Use the same
    // deterministic graph scan as the packaged performance scenario.
    const scan = await vscode.commands.executeCommand('builderforce.workspace.runComposerCommand', '/scan');
    if (!scan?.handled || scan.reply.kind !== 'text' || scan.reply.tone === 'error') {
      throw new Error(scan?.reply?.lines?.join('\n') || 'The packaged composer did not handle /scan');
    }
    await vscode.commands.executeCommand(graphCommand);
    fs.writeFileSync(path.join(__dirname, 'completed'), graphCommand);
  } catch (error) {
    fs.writeFileSync(path.join(__dirname, 'failed'), String(error));
    throw error;
  }
};
