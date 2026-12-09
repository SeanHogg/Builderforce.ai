import { strict as assert } from 'node:assert';
import { get as httpsGet } from 'node:https';
import { connect } from 'node:net';
import * as vscode from 'vscode';
import type { ComposerOutcome, ComposerReply } from '@seanhogg/builderforce-brain-embedded/composerCommands';
import { approveNativeConsent } from './offlineConsent';

function connectToLauncher(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(); });
    socket.once('error', reject);
  });
}

/**
 * A label key that only the launcher page shipped from builderforce-webcontainers 2026.11.51 onward
 * carries (the launch-log UI). Finding it in the served `page.js` proves the installed VSIX bundles the
 * launcher assets of the runtime it pins, not stale ones (2026.11.38 lacked it). No version is hard-coded.
 */
const LAUNCH_LOG_MARKER = 'launchLogPlan';

function fetchLauncherText(url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    // The launcher serves HTTPS from its own local CA (host.ts `tls: { storeDir: caDir }`), which this
    // test process does not trust (the install flow skips OS trust). Verification is disabled for this
    // single request only, and only ever against localhost.
    // `timeout` (10s) only emits an event, so the 'timeout' handler below destroys the request.
    // `agent: false` uses a fresh non-keep-alive socket so none stays open into `/launch stop`.
    const request = httpsGet(url, { rejectUnauthorized: false, timeout: 10_000, agent: false }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
      response.on('error', reject);
    });
    request.once('timeout', () => request.destroy(new Error(`timeout GET ${url}`)));
    request.once('error', reject);
  });
}

async function verifyLauncherServesPinnedRuntimePage(link: string): Promise<void> {
  const label = 'regression: the installed VSIX serves the launcher page of its pinned runtime';
  const page = await fetchLauncherText(link);
  assert.equal(page.status, 200, `${label}: GET ${link} returned ${page.status}`);
  assert.ok(page.body.includes('<div id="app">'), `${label}: GET ${link} did not serve the launcher HTML (no <div id="app">)`);
  const src = /<script\b[^>]*\bsrc=["']([^"']*page\.js[^"']*)["']/i.exec(page.body)?.[1];
  assert.ok(src, `${label}: ${link} has no page.js script tag`);
  const scriptUrl = new URL(src, link).toString();
  const script = await fetchLauncherText(scriptUrl);
  assert.equal(script.status, 200, `${label}: GET ${scriptUrl} returned ${script.status}`);
  assert.ok(script.body.includes(LAUNCH_LOG_MARKER), `${label}: GET ${scriptUrl} lacks "${LAUNCH_LOG_MARKER}"; the VSIX bundles a stale launcher page`);
}

function textReply(outcome: ComposerOutcome, tone?: 'info' | 'error'): Extract<ComposerReply, { kind: 'text' }> {
  assert.ok(outcome.handled && outcome.reply.kind === 'text', 'Expected a text reply');
  if (tone) assert.equal(outcome.reply.tone, tone, outcome.reply.lines.join('\n'));
  return outcome.reply;
}

export async function verifyPackagedComposer(): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, 'Expected a disposable workspace');
  const files = vscode.workspace.fs;
  const uri = (relative: string) => vscode.Uri.joinPath(folder.uri, relative);
  for (const fixture of ['package.json', 'server.js', '.builderforce/builderforce.json']) {
    await assert.rejects(Promise.resolve(files.stat(uri(fixture))), (error: Error) => error instanceof vscode.FileSystemError && error.code === 'FileNotFound');
  }
  const line = async (text: string) => vscode.commands.executeCommand<ComposerOutcome>('builderforce.workspace.runComposerCommand', text);
  const portFile = process.env.BF_VSIX_DEBUG_PORT_FILE;
  assert.ok(portFile);
  await files.writeFile(uri('package.json'), Buffer.from(JSON.stringify({ name: 'qa-app', scripts: { start: 'node server.js' } })));
  await files.writeFile(uri('server.js'), Buffer.from("require('node:http').createServer((req,res)=>res.end('healthy')).listen(3000)"));
  const running = new AbortController();
  try {
    const [authored] = await Promise.all([line('/manifest init').finally(() => running.abort()), approveNativeConsent(portFile, running.signal, 'writeManifest')]);
    textReply(authored, 'info');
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
    const launched = textReply(started);
    assert.ok(launched.link, launched.lines.join('\n'));
    const address = new URL(launched.link);
    assert.equal(address.hostname, 'localhost');
    assert.equal(address.protocol, 'https:');
    await connectToLauncher(Number(address.port));
    await verifyLauncherServesPinnedRuntimePage(launched.link);
    const stopped = await line('/launch stop');
    assert.match(textReply(stopped, 'info').lines.join('\n'), /Stopped the launcher/);
    await assert.rejects(connectToLauncher(Number(address.port)), { code: 'ECONNREFUSED' });
  } finally {
    trust.abort();
  }
  // Exercise the installed runtime admission path with a capability this launcher explicitly declines.
  manifest.jobs = { nightly: { schedule: '0 1 * * *', run: { service, command: 'node server.js' } } };
  await files.writeFile(manifestUri, Buffer.from(JSON.stringify(manifest)));
  const declined = await line('/launch');
  assert.match(textReply(declined, 'error').lines.join('\n'), /jobs\.nightly/);
  const stopped = await line('/launch stop');
  assert.match(textReply(stopped, 'info').lines.join('\n'), /No launcher is running/);
}
