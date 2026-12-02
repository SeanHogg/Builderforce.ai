import { strict as assert } from 'node:assert';
import { connect } from 'node:net';
import * as vscode from 'vscode';
import type { ComposerInputResult } from '../src/composerCommands/reply';
import { approveNativeConsent } from './offlineConsent';

function connectToLauncher(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(); });
    socket.once('error', reject);
  });
}

export async function verifyPackagedComposer(): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, 'Expected a disposable workspace');
  const files = vscode.workspace.fs;
  const uri = (relative: string) => vscode.Uri.joinPath(folder.uri, relative);
  for (const fixture of ['package.json', 'server.js', '.builderforce/builderforce.json']) {
    await assert.rejects(Promise.resolve(files.stat(uri(fixture))), (error: Error) => error instanceof vscode.FileSystemError && error.code === 'FileNotFound');
  }
  const line = async (text: string) => vscode.commands.executeCommand<ComposerInputResult>('builderforce.workspace.runComposerCommand', text);
  const portFile = process.env.BF_VSIX_DEBUG_PORT_FILE;
  assert.ok(portFile);
  await files.writeFile(uri('package.json'), Buffer.from(JSON.stringify({ name: 'qa-app', scripts: { start: 'node server.js' } })));
  await files.writeFile(uri('server.js'), Buffer.from("require('node:http').createServer((req,res)=>res.end('healthy')).listen(3000)"));
  const running = new AbortController();
  try {
    const [authored] = await Promise.all([line('/manifest init').finally(() => running.abort()), approveNativeConsent(portFile, running.signal, 'writeManifest')]);
    assert.ok(authored.handled && authored.reply.kind === 'text' && authored.reply.tone === 'info');
  } finally {
    running.abort();
  }
  const manifestUri = uri('.builderforce/builderforce.json');
  const manifest = JSON.parse(Buffer.from(await files.readFile(manifestUri)).toString());
  assert.equal(manifest.version, 1);
  const service = Object.keys(manifest.services)[0];
  assert.ok(service, 'Manifest must describe the detected service');
  const trust = new AbortController();
  try {
    const [started] = await Promise.all([line('/launch').finally(() => trust.abort()), approveNativeConsent(portFile, trust.signal, 'skipTrust')]);
    assert.ok(started.handled && started.reply.kind === 'text' && started.reply.link,
      started.handled && started.reply.kind === 'text' ? started.reply.lines.join('\n') : 'Expected a launcher link');
    const address = new URL(started.reply.link);
    assert.equal(address.hostname, 'localhost');
    assert.equal(address.protocol, 'https:');
    await connectToLauncher(Number(address.port));
    const stopped = await line('/launch stop');
    assert.ok(stopped.handled && stopped.reply.kind === 'text' && stopped.reply.tone === 'info');
    assert.match(stopped.reply.lines.join('\n'), /Stopped the launcher/);
    await assert.rejects(connectToLauncher(Number(address.port)), { code: 'ECONNREFUSED' });
  } finally {
    trust.abort();
  }
  // Exercise the installed runtime admission path with a capability this launcher explicitly declines.
  manifest.jobs = { nightly: { schedule: '0 1 * * *', run: { service, command: 'node server.js' } } };
  await files.writeFile(manifestUri, Buffer.from(JSON.stringify(manifest)));
  const declined = await line('/launch');
  assert.ok(declined.handled && declined.reply.kind === 'text' && declined.reply.tone === 'error');
  assert.match(declined.reply.lines.join('\n'), /jobs\.nightly/);
  const stopped = await line('/launch stop');
  assert.ok(stopped.handled && stopped.reply.kind === 'text' && stopped.reply.tone === 'info');
  assert.match(stopped.reply.lines.join('\n'), /No launcher is running/);
}
