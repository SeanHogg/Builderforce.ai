/** Isolated composer control + real host selection. No credentials or external providers. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { sourcePackageAliasMap } from './sourcePackages.mjs';

// Replace the account, engine discovery and page adapter. A fitting request must
// reach the same real BFI worker as the direct probe, through the host stream.
const fixtures = {
  '@seanhogg/builderforce-brain-embedded': `
    export {createHostModelStream} from '../packages/brain-embedded/src/hostModelStream'
    export {streamChatCompletion} from '../packages/brain-embedded/src/streamChatCompletion'
    export {NO_LOCAL_MODEL} from '../packages/brain-embedded/src/chatError'
    export const resolveBrainStream = config => config.stream
  `,
  'next-intl': 'export const useTranslations = () => id => id',
  webInferenceMode: `
    export const readStoredInferenceMode = () => 'hybrid'
    export const subscribeWebInferenceMode = () => () => {}
    export const webSignedIn = () => true
  `,
  webRequestGate: "export const webInferencePolicyFor = () => ({chosen:true, mode:'hybrid', snapshot:{gatewayInference:true}})",
  '../auth': "export const getStoredTenantToken = () => 'x.' + btoa(JSON.stringify({tid:'t', sub:'u'})) + '.x'",
  './reportError': 'export const recordedFailure = () => () => {}',
  './localFirst': `
    export const refuseNetwork = async () => { throw Error('Blocked') }
    export const webLocalSuccess = undefined
    export const createBrowserLocalFirstStream = () => async () => ({text:'device-only'})
    const model = {ref:'local/bfi/test', provider:'bfi', model:'test', tools:true, contextTokens:8192}
    export const browserPageEngines = () => ({
      probe: async () => [{provider:'bfi', endpoint:{baseUrl:'http://bfi.local'}, reachable:true, models:[model]}],
      fetch: () => async (_url, init) => {
        const prompt = JSON.parse(init.body).messages.at(-1).content
        const result = await window.generateLocal(prompt)
        return new Response(window.completion(result.output, result.finish), {headers:{'content-type':'text/event-stream'}})
      }
    })
  `,
};

const entry = `
  import {createRoot} from 'react-dom/client'
  import {WorldAutoRouting} from './src/components/creation-canvas/WorldAutoRouting'
  import {worldRunStream} from './src/lib/brain/worldRunStream'
  createRoot(document.body).render(<WorldAutoRouting signedIn auto projectId={7} running={false}/>)
  const config = {
    stream: () => {throw Error('Unexpected connected route')},
    transport: {baseUrl:location.origin, getToken:()=>'fixture'}
  }
  window.runWorldPrompt = async content => {
    const run = worldRunStream(config, {projectId:7, persistence:'server'})
    return (await run({messages:[{role:'user', content}], maxTokens:64})).text
  }
`;

async function bundle(repo) {
  const front = join(repo, 'frontend');
  const { build } = createRequire(join(front, 'package.json'))('esbuild');
  const aliases = sourcePackageAliasMap(repo);
  const result = await build({
    bundle: true, write: false, platform: 'browser', jsx: 'automatic', outfile: 'bundle.js',
    define: { 'process.env.NODE_ENV': '"production"' },
    stdin: { resolveDir: front, loader: 'tsx', contents: entry },
    plugins: [{
      name: 'world-fixtures',
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, ({ path, importer }) => {
          const key = /\/(webInferenceMode|webRequestGate)$/.test(path) ? path.split('/').pop() : path;
          if (key === '../auth' && !importer.endsWith('worldFreeConsent.ts')) return;
          if (Object.hasOwn(fixtures, key)) return { path: key, namespace: 'fixture' };
          if (path.startsWith('@/')) return { path: join(front, 'src', path.slice(2) + '.ts') };
          if (aliases[path]) return { path: aliases[path] };
        });
        builder.onLoad({ filter: /.*/, namespace: 'fixture' }, ({ path }) =>
          ({ contents: fixtures[path], resolveDir: front }));
      },
    }],
  });
  return result.outputFiles.find(file => file.path.endsWith('.js')).text;
}

function completion(content, finish_reason = 'stop') {
  return 'data: ' + JSON.stringify({ choices: [{ delta: { content }, finish_reason }] }) + '\n\ndata: [DONE]\n\n';
}

export async function prepareWorldRoute(page, repo) {
  const calls = [];
  const endpoint = new URL('/llm/v1/free/chat/completions', page.url()).href;
  await page.route('**/llm/**', route => {
    calls.push(route.request().url());
    return route.fulfill({
      headers: { 'content-type': 'text/event-stream', 'x-builderforce-funding': 'free-only' },
      body: completion('free'),
    });
  });
  await page.addScriptTag({ content: 'window.completion = ' + completion.toString() });
  await page.addScriptTag({ content: await bundle(repo) });
  await page.locator('summary').click();
  await page.getByText('worldFreeAllow').click();
  return async () => {
    assert.deepEqual(calls, []);
    const oversized = () => page.evaluate(() => window.runWorldPrompt('x'.repeat(65536)));
    assert.equal(await oversized(), 'free');
    await page.getByText('worldDevice').click();
    assert.equal(await oversized(), 'device-only');
    assert.deepEqual(calls, [endpoint]);
    console.log(JSON.stringify({ event: 'routing', localGatewayCalls: 0, simulatedFreeCalls: 1, revoked: true }));
  };
}
