import { describe, expect, it } from 'vitest';
import type { BrainAction } from '@seanhogg/builderforce-brain-embedded';
import { createMemoryRecords } from '../store/records';
import { createActionLedger } from '../tools/ledger';
import { createElementCache, createWorkingTab, type TabPort } from '../tools/tabPort';
import type { SafetyContext } from '../tools/safety';
import { rovrRunCatalog, type RovrRunCatalogDeps } from './rovrRunCatalog';

const NO_TABS: TabPort = {
  listTabs: async () => [],
  getTab: async () => null,
  activate: async () => undefined,
  navigate: async () => { throw new Error('none'); },
  send: async () => { throw new Error('none'); },
  screenshot: async () => { throw new Error('none'); },
};

function deps(overrides: Partial<RovrRunCatalogDeps> = {}): RovrRunCatalogDeps {
  const records = createMemoryRecords();
  return {
    tabs: NO_TABS,
    working: createWorkingTab(),
    cache: createElementCache(),
    ledger: createActionLedger(records),
    allowedOrigins: () => new Set(),
    safety: (): SafetyContext => ({ url: null, allowedOrigins: new Set(), factsFor: () => undefined }),
    playbooks: { list: async () => [] },
    addTask: async () => { throw new Error('not in this test'); },
    platformActions: async () => [],
    ...overrides,
  };
}

const namesOf = (specs: readonly unknown[]) => specs.map((spec) => (spec as { function: { name: string } }).function.name);

describe('rovrRunCatalog', () => {
  it("offers Rovr's browser tools and runs them on the tab port", async () => {
    const catalog = await rovrRunCatalog(deps()).catalog(-1);
    expect(namesOf(catalog.specs)).toContain('browser_list_tabs');
    expect(await catalog.run('browser_list_tabs', {})).toMatchObject({ ok: true });
  });

  it("adds the platform's actions beside the browser tools", async () => {
    const action = { name: 'tasks_list', description: 'List tasks.', parameters: { type: 'object', properties: {} }, run: async () => ({ ok: true }) } as unknown as BrainAction;
    const catalog = await rovrRunCatalog(deps({ platformActions: async () => [action] })).catalog(-1);
    expect(namesOf(catalog.specs)).toEqual(expect.arrayContaining(['browser_list_tabs', 'tasks_list']));
  });

  it('regression: the prompt names the origins allowed NOW, not those allowed when the catalog was built', async () => {
    let allowed = new Set<string>(['https://a.example']);
    const ports = rovrRunCatalog(deps({ allowedOrigins: () => allowed }));
    allowed = new Set(['https://b.example']);
    const prompt = await ports.systemPrompt();
    expect(prompt).toContain('https://b.example');
    expect(prompt).not.toContain('https://a.example');
  });
});
