/**
 * The Growth Workforce POC through the REAL launcher (`createLocalLauncher`, as `/launch` runs it) with the VS Code
 * extension's `agents` page plugin (`clients/vscode/out/bfwc/plugins/agents.js`, built by its esbuild) and a SCRIPTED
 * model behind the launcher's AI relay — no network model, no credential.
 *
 * The project is the starter kit's `growth-workforce` extra (its manifest is validated by the launcher like any
 * launch); its services are swapped for one tiny node service so the run is about the workforce, not npm installs.
 *
 * What it proves: the manifest's agents appear in the Agent World, first, without a click; a person starts the
 * workforce; the executive reads the three FIXTURE sources and publishes one opportunity that wakes content, sales and
 * knowledge (and not research); both external actions wait for a person and are recorded as simulated; and a reload
 * recovers the workforce from its IndexedDB checkpoint (the environment's state policy is durable by default).
 *
 * Needs a webcontainers build with launcher page plugins: point BFWC_LAUNCHER_MODULE at its
 * `dist/launcher/server/index.js` until that release is what `frontend/` installs; skipped otherwise.
 */
import { test as base, expect, type Locator } from '@playwright/test';
import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const launcherModule = process.env.BFWC_LAUNCHER_MODULE
  ? pathToFileURL(process.env.BFWC_LAUNCHER_MODULE).href
  : pathToFileURL(join(root, 'frontend/node_modules/@seanhogg/builderforce-webcontainers/dist/launcher/server/index.js')).href;
const pluginBundle = join(root, 'clients/vscode/out/bfwc/plugins/agents.js');

const test = base.extend<{ directory: string }>({
  directory: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), 'builderforce-workforce-'));
    try {
      await use(directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
});

test.use({ ignoreHTTPSErrors: true, launchOptions: { args: ['--ignore-certificate-errors'] } });
test.describe.configure({ timeout: 240_000 });

type Completion = { content?: string; tool?: [string, Record<string, unknown>] };

/** Each agent's turns, by how many tool results its run has seen; past the script, it reports. */
const SCRIPTS: Record<string, Completion[]> = {
  executive: [
    { tool: ['intel_sources_read', { source: 'hn-fixture' }] },
    { tool: ['intel_sources_read', { source: 'github-fixture' }] },
    { tool: ['intel_sources_read', { source: 'reddit-fixture' }] },
    { tool: ['knowledge_write', { kind: 'opportunity', title: 'Acme needs an agent platform', body: 'Builders ask for agent runtimes; Acme ships one and is hiring a platform team.', sources: ['hn-fixture:1', 'github-fixture:acme-agents', 'reddit-fixture:r1'], confidence: 0.7 }] },
    { tool: ['bus_publish', { event: 'opportunity.detected', summary: 'Acme is building an AI agent platform team; small teams ask what to run agents on.', refs: ['hn-fixture:1', 'github-fixture:acme-agents', 'reddit-fixture:r1'] }] },
    { content: 'Published opportunity.detected for Acme.' },
  ],
  content: [
    { tool: ['knowledge_search', { query: 'Acme agent platform' }] },
    { tool: ['external_publish', { channel: 'blog', title: 'What small teams run their agents on', body: 'A short guide to what builders on HN are asking for.', sources: ['hn-fixture:1'] }] },
    { content: 'Post published (simulated).' },
  ],
  sales: [
    { tool: ['external_crm_lead', { company: 'Acme', reason: 'Hiring a platform team to run AI agents', sources: ['reddit-fixture:r1', 'github-fixture:acme-agents'] }] },
    { content: 'Lead recorded for Acme (simulated).' },
  ],
  knowledge: [
    { tool: ['knowledge_write', { kind: 'note', title: 'Acme: hiring and repo growth', body: 'Links the hiring post to the repo growth.', sources: ['reddit-fixture:r1', 'github-fixture:acme-agents'] }] },
    { content: 'Filed the note.' },
  ],
};

/** The launcher's host model relay, scripted: an OpenAI-compatible answer per turn, chosen by the asking agent. */
function scriptedRelay(asked: string[]) {
  return async function* forwardAi(request: { resourceId: string; body: Uint8Array }): AsyncGenerator<Uint8Array> {
    const body = JSON.parse(new TextDecoder().decode(request.body)) as { messages: Array<{ role: string; content: string }> };
    const agent = /You are "([a-z-]+)"/.exec(body.messages.map((message) => message.content).join('\n'))?.[1] ?? '?';
    asked.push(`${request.resourceId}:${agent}`);
    const turn = body.messages.filter((message) => message.role === 'tool').length;
    const step = SCRIPTS[agent]?.[turn] ?? { content: 'Done.' };
    const message = step.tool
      ? { role: 'assistant', content: '', tool_calls: [{ id: `${agent}-${turn}`, type: 'function', function: { name: step.tool[0], arguments: JSON.stringify(step.tool[1]) } }] }
      : { role: 'assistant', content: step.content };
    yield new TextEncoder().encode(JSON.stringify({ model: 'scripted/model', choices: [{ finish_reason: step.tool ? 'tool_calls' : 'stop', message }], usage: { prompt_tokens: 200, completion_tokens: 40 } }));
  };
}

/** The Agent World's stylesheet, as the extension serves it (`launcherPlugins.ts`). */
let style = '';
/** The entry's lazily loaded sibling modules, read as the extension reads them. */
let chunks: ReadonlyMap<string, () => Promise<string>>;

/** `researchTriggers`: replaces the research agent's triggers (a cron trigger, for the scheduler's agent fire). */
async function writeProject(directory: string, options: { researchTriggers?: unknown[] } = {}): Promise<string> {
  const kitModule = join(directory, 'kits.mjs');
  await build({
    stdin: { resolveDir: root, contents: `
      export { composeKit } from './packages/ide-templates/src/kits/index.ts';
      export { WORKFORCE_CONTROL_CSS as WORLD_CSS } from '@builderforce/agent-world';
      export { pluginChunks } from './clients/vscode/src/composerCommands/launcherAgents/pluginChunks.ts';
    ` },
    tsconfig: join(root, 'frontend/tsconfig.json'), outfile: kitModule, bundle: true, platform: 'node', format: 'esm',
  });
  const { composeKit, WORLD_CSS, pluginChunks } = await import(pathToFileURL(kitModule).href);
  style = WORLD_CSS;
  chunks = pluginChunks(dirname(pluginBundle));
  const kit = composeKit('react-node', ['growth-workforce']);
  expect(kit.issues).toEqual([]);
  const agents = kit.manifest.agents as Record<string, Record<string, unknown>>;
  const manifest = {
    ...kit.manifest,
    ...(options.researchTriggers ? { agents: { ...agents, research: { ...agents.research, triggers: options.researchTriggers } } } : {}),
    services: { api: { runtime: 'node', root: '/api', command: 'node server.js', port: 8000, readiness: { http: '/health' } } },
    ingress: { routes: [{ path: '/', service: 'api' }] },
  };
  const files: Record<string, string> = {
    ...Object.fromEntries(Object.entries<string>(kit.files).filter(([path]) => path.startsWith('agents/'))),
    '.builderforce/builderforce.json': JSON.stringify(manifest, null, 2),
    'api/server.js': `require('node:http').createServer((req, res) => res.end(req.url === '/health' ? 'ok' : 'growth')).listen(8000);\n`,
  };
  const projectDir = join(directory, 'project');
  for (const [name, source] of Object.entries(files)) {
    const path = join(projectDir, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, source);
  }
  return projectDir;
}

/** The grants are reviewed as soon as the workforce is launched; there is no team brief before them (2dc4a20c0 removed it). */
async function acceptGrants(world: Locator) {
  await world.getByRole('button', { name: 'Accept and activate', exact: true }).click({ timeout: 120_000 });
}

/** Work is given to one agent, from its own panel: here the lead's. */
async function briefLead(world: Locator, brief: string) {
  await world.getByRole('button', { name: /^executive,/ }).click();
  await world.getByRole('textbox', { name: 'Assign', exact: true }).fill(brief);
  await world.getByRole('button', { name: 'Assign', exact: true }).click();
}

test('launches the Growth Workforce into the Agent World, gates its actions, and recovers it after a reload', async ({ page, directory }, info) => {
  const launcher = await import(launcherModule);
  // A missing prerequisite fails the run with its fix: a skipped acceptance run reads as a passed one.
  if (typeof launcher.launcherPluginStylePath !== 'function') throw new Error('This webcontainers build has no launcher page plugins (2026.11.53+); set BFWC_LAUNCHER_MODULE.');
  if (!existsSync(pluginBundle)) throw new Error('Build the VS Code extension first (node esbuild.mjs in clients/vscode): it writes the agents plugin.');

  const projectDir = await writeProject(directory);
  const asked: string[] = [];
  const instance = await launcher.createLocalLauncher({
    projectDir,
    tls: { storeDir: join(directory, 'ca') },
    forwardAi: scriptedRelay(asked),
    plugins: [{ id: 'agents', module: await readFile(pluginBundle, 'utf8'), chunks, style, config: { tab: 'Agents', failed: 'Failed: {message}', noModel: 'No model relay.', labels: {} } }],
  });
  try {
    await page.goto(instance.url);

    // The manifest asks for the world first (`world.preview: agents`): its tab is open, not the application's.
    await expect(page.getByRole('tab', { name: 'Agents' })).toHaveAttribute('aria-selected', 'true', { timeout: 120_000 });
    const world = page.locator('.bfw');
    // Exactly "Agents": the grant review beside it has a table of its own, captioned "5 agents".
    const agents = world.getByRole('table', { name: 'Agents', exact: true }).locator('tbody tr');
    await expect(agents).toHaveCount(5);
    await expect(agents.locator('td:nth-child(3)')).toHaveText(['Headquarters', 'Research', 'Growth', 'Growth', 'Knowledge']);

    // Nothing runs, and nothing is spent, until a person accepts what the workforce asks for (AVR-16) and starts it.
    expect(asked).toEqual([]);
    await acceptGrants(world);
    await briefLead(world, 'Find a market opportunity in the sample sources and propose actions.');

    // Supervised: both external actions wait for a person.
    const approve = world.locator('.bfw-approval .bfw-approve');
    for (let answered = 0; answered < 2; answered += 1) {
      await expect(approve.first()).toBeVisible({ timeout: 60_000 });
      await approve.first().click();
    }
    const feed = world.locator('.bfw-feed');
    for (const agent of ['executive', 'content', 'sales', 'knowledge']) await expect(feed).toContainText(`${agent} finished`, { timeout: 60_000 });
    await expect(feed).toContainText('executive → content, sales, knowledge: opportunity.detected');
    await expect(world.locator('.bfw-notice-fixture')).toBeVisible();
    await expect(world.locator('.bfw-tallies')).toHaveText('2 knowledge records · 2 simulated actions');

    const shot = info.outputPath('agent-world.png');
    await page.screenshot({ path: shot, fullPage: true });
    await info.attach('agent-world', { path: shot, contentType: 'image/png' });

    // One model relay, the manifest's `ai` resource; research was never woken.
    expect(new Set(asked)).toEqual(new Set(['ai:executive', 'ai:content', 'ai:sales', 'ai:knowledge']));

    // A reload recovers the workforce from its checkpoint: the same records, and nothing re-run or re-recorded.
    const before = asked.length;
    await page.reload();
    // The review is asked for again on every launch; the checkpoint is recovered once it is accepted.
    await acceptGrants(page.locator('.bfw'));
    await expect(page.locator('.bfw-feed')).toContainText('Recovered from a checkpoint; 0 tasks resumed', { timeout: 120_000 });
    await expect(page.locator('.bfw-tallies')).toHaveText('2 knowledge records · 2 simulated actions');
    expect(asked.length).toBe(before);
  } finally {
    await instance.close();
  }
});

test('fires an agent\'s cron trigger through the launch\'s scheduler once the person accepted the grants', async ({ page, directory }) => {
  const launcher = await import(launcherModule);
  if (typeof launcher.launcherPluginStylePath !== 'function') throw new Error('This webcontainers build has no launcher page plugins (2026.11.53+); set BFWC_LAUNCHER_MODULE.');
  if (!existsSync(pluginBundle)) throw new Error('Build the VS Code extension first (node esbuild.mjs in clients/vscode): it writes the agents plugin.');

  // Research wakes every minute on its own: no event, no kickoff, no Start.
  const projectDir = await writeProject(directory, { researchTriggers: [{ cron: '* * * * *' }] });
  const asked: string[] = [];
  const instance = await launcher.createLocalLauncher({
    projectDir,
    tls: { storeDir: join(directory, 'ca') },
    forwardAi: scriptedRelay(asked),
    plugins: [{ id: 'agents', module: await readFile(pluginBundle, 'utf8'), chunks, style, config: { tab: 'Agents', failed: 'Failed: {message}', noModel: 'No model relay.', labels: {} } }],
  });
  try {
    await page.goto(instance.url);
    const world = page.locator('.bfw');
    // Nothing runs before the grants are accepted; the workforce is never started by hand.
    await acceptGrants(world);
    await expect.poll(() => asked, { timeout: 70_000 }).toContain('ai:research');
    await expect(world.locator('.bfw-feed')).toContainText('research finished', { timeout: 60_000 });
  } finally {
    await instance.close();
  }
});
