import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { canReplaceExportDir } from './exportDirRule';
import { browserEnvironmentOf, kitScenarios } from './exportScenarios';
import { listStarterKits } from './registry';

const MANIFEST = '.builderforce/builderforce.json';

describe('kitScenarios', () => {
  const scenarios = kitScenarios();

  it('has every listed starter kit exactly once, growth-workforce included', () => {
    expect(scenarios.map((s) => s.name).sort()).toEqual(listStarterKits().map((k) => k.value).sort());
    expect(scenarios.map((s) => s.name)).toContain('growth-workforce');
  });

  it('names are unique, sorted and filesystem-safe', () => {
    const names = scenarios.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    for (const name of names) expect(name).toMatch(/^[a-z0-9][a-z0-9-]*$/);
  });

  it('ships a v1 manifest whose service ids are the expected services', () => {
    for (const scenario of scenarios) {
      const manifest = JSON.parse(scenario.files[MANIFEST]!);
      expect(manifest.version, scenario.name).toBe(1);
      expect(scenario.expectServices, scenario.name).toEqual(Object.keys(manifest.services));
    }
  });

  it('regression: a kit that declares a browser environment gets that environment\'s name (the kits\' "local")', () => {
    for (const scenario of scenarios) {
      const manifest = JSON.parse(scenario.files[MANIFEST]!);
      expect(manifest.environments.local.target, scenario.name).toBe('browser');
      expect(scenario.environment, scenario.name).toBe('local');
    }
  });
});

describe('browserEnvironmentOf', () => {
  it('names the first browser-targeting environment, and none when the manifest declares none', () => {
    expect(browserEnvironmentOf({ prod: { target: 'cloudflare' }, dev: { target: 'browser' }, local: { target: 'browser' } })).toBe('dev');
    expect(browserEnvironmentOf({ prod: { target: 'cloudflare' } })).toBeUndefined();
    expect(browserEnvironmentOf(undefined)).toBeUndefined();
  });
});

describe('exportKits: the scenarios.json written to disk', () => {
  it('regression: holds exactly the harness contract fields, dir === name, and every dir has its manifest', async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), 'bf-kits-test-'));
    try {
      // @ts-ignore plain .mjs script, no type declarations
      const { exportKits } = await import('../../scripts/exportKits.mjs');
      await exportKits(out);
      const index = JSON.parse(await readFile(path.join(out, 'scenarios.json'), 'utf8')) as Array<Record<string, unknown>>;
      expect(index.map((e) => e.name)).toEqual(kitScenarios().map((s) => s.name));
      for (const entry of index) {
        expect(Object.keys(entry).every((k) => ['name', 'label', 'dir', 'environment', 'expect'].includes(k)), String(entry.name)).toBe(true);
        for (const required of ['name', 'label', 'dir', 'expect']) expect(entry, String(entry.name)).toHaveProperty(required);
        expect(entry.dir).toBe(entry.name);
        expect(Object.keys(entry.expect as object)).toEqual(['services']);
        await expect(access(path.join(out, String(entry.dir), '.builderforce', 'builderforce.json'))).resolves.toBeUndefined();
      }
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('canReplaceExportDir', () => {
  it('regression: only an empty folder or one this export made may be cleared', () => {
    expect(canReplaceExportDir([])).toBe(true);
    expect(canReplaceExportDir(['scenarios.json', 'react-node'])).toBe(true);
    expect(canReplaceExportDir(['Documents', 'notes.txt'])).toBe(false);
  });
});
