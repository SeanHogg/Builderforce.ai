/**
 * Serve Synapse's Vite output on a resource origin separate from the webview.
 * Chromium loads the real module worker via the webview's blob wrapper. No
 * network, inline scripts, JS eval or project files are needed for this test.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const shell = 'https://webview.test';
const resources = 'https://resources.test';
const output = fileURLToPath(new URL('../../clients/vscode/media/webview/', import.meta.url));
const wrapperURL = new URL('../../clients/vscode/webview/src/engines/resourceModuleWorker.ts', import.meta.url);

export async function prepareSynapseTraining(page) {
  const modules = new Map();
  for (const entry of readdirSync(output, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.js')) continue;
    const file = join(entry.parentPath, entry.name);
    const relative = file.slice(output.length).replaceAll('\\', '/');
    modules.set('/' + relative, file);
  }
  const candidates = [...modules.keys()].filter(path => /\/(?:asset-)?containerProcess(?:-[\w-]+)?\.js$/.test(path));
  assert.equal(candidates.length, 1, 'Expected exactly one Vite containerProcess worker in media/webview');
  const [worker] = candidates;
  assert([...modules].some(([path, file]) => path !== worker && readFileSync(file, 'utf8').includes(worker.slice(1))),
    'The webview must reference the training worker it ships');
  console.log('Synapse training worker', worker);

  const policy = [
    "default-src 'none'",
    "script-src " + resources + " 'wasm-unsafe-eval' blob:",
    'worker-src ' + resources + ' blob:',
    "connect-src 'none'",
  ].join('; ');
  const wrapper = stripTypeScriptTypes(readFileSync(wrapperURL, 'utf8'));
  await page.context().route('**/*', route => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin === shell && pathname === '/') {
      return route.fulfill({
        contentType: 'text/html', headers: { 'Content-Security-Policy': policy },
        body: '<!doctype html><title>Synapse training</title>',
      });
    }
    if (origin !== resources) return route.abort();
    const file = modules.get(pathname);
    if (!file && pathname !== '/wrapper.js') return route.abort();
    return route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': shell },
      body: file ? readFileSync(file) : wrapper,
    });
  });
  await page.goto(shell);
  return { asset: resources + worker, wrapper: resources + '/wrapper.js' };
}
