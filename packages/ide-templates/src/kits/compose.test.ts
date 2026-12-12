import { describe, expect, it } from 'vitest';
import { composeKit, composeParts, resolveKit } from './compose';
import { KIT_PARTS, NAMED_KITS, listKitOptions } from './registry';
import { ASSIGNMENT_EVENTS } from './parts/growthWorkforce';
import type { KitPart } from './types';

/** Where a kit's manifest lives: inside `.builderforce/`, never at the project root (PRD 49). */
const MANIFEST_FILE = '.builderforce/builderforce.json';
const KIT_ROOT_FILES = new Set([MANIFEST_FILE, 'README.md']);

describe('composeKit — the W11 kit matrix (steps 1–2 inputs)', () => {
  for (const kitId of NAMED_KITS) {
    for (const extras of [[], ['postgres']]) {
      it(`${kitId}${extras.length ? ` --with ${extras.join(',')}` : ''} composes with zero issues and a runnable v1 manifest`, () => {
        const kit = composeKit(kitId, extras);
        expect(kit.issues).toEqual([]);

        const { manifest } = kit;
        // No `$schema`: it would win over the editor's schema association (app-detect manifestShape.ts).
        expect(kit.manifestText).not.toContain('$schema');
        expect(manifest.version).toBe(1);
        expect(manifest.services.web).toMatchObject({ root: '/web', role: 'frontend', port: 5173 });
        expect(manifest.services.web!.dependsOn).toContain('api');
        expect(manifest.services.api).toMatchObject({ root: '/api', role: 'backend', port: 8000, readiness: { http: '/health' } });
        expect(manifest.ingress.routes).toEqual([{ path: '/api', service: 'api' }, { path: '/', service: 'web' }]);
        expect(manifest.environments.local).toEqual({ target: 'browser', tier: 'non-production', debug: true });
        expect(manifest.environments.prod).toEqual({ target: 'cloudflare', tier: 'production' });

        // Every dependency is a declared service, and every one-off install is held to exit-zero.
        for (const service of Object.values(manifest.services)) {
          for (const dep of service.dependsOn ?? []) expect(manifest.services[dep]).toBeDefined();
        }
        for (const [id, service] of Object.entries(manifest.services)) {
          if (id.startsWith('install-')) expect(service).toMatchObject({ readiness: { exitZero: true }, restart: 'never' });
        }

        for (const path of Object.keys(kit.files)) {
          if (!KIT_ROOT_FILES.has(path)) expect(path).toMatch(/^(web|api)\//);
        }
        expect(kit.files[MANIFEST_FILE]).toBe(kit.manifestText);
        expect(kit.files['builderforce.json']).toBeUndefined();
        expect(kit.files['README.md']).toContain(`\`${MANIFEST_FILE}\``);
        expect(JSON.parse(kit.manifestText)).toEqual(manifest);
        expect(kit.files['README.md']).toContain('/launch');

        if (extras.includes('postgres')) {
          expect(manifest.resources).toEqual({ db: { type: 'postgres', persistent: true } });
          expect(manifest.services.api!.uses).toEqual(['db']);
          expect(kit.files['api/migrations/001_items.sql']).toContain('CREATE TABLE IF NOT EXISTS items');
        } else {
          expect(manifest.resources).toBeUndefined();
          expect(manifest.services.api!.uses).toBeUndefined();
        }
      });
    }
  }

  it('runs a mobile kit on its own runtime, installing on node, with a device section in the README', () => {
    const kit = composeKit('expo-node');
    expect(kit.manifest.services.web).toMatchObject({ runtime: 'expo', dependsOn: ['install-web', 'api'] });
    expect(kit.manifest.services['install-web']!.runtime).toBe('node');
    expect(kit.files['README.md']).toContain('EXPO_PUBLIC_API_URL');
    const capacitor = composeKit('capacitor-node');
    expect(capacitor.manifest.services.web!.runtime).toBe('capacitor');
    expect(capacitor.files['web/package.json']).toContain('@capacitor/core');
    expect(composeKit('react-node').files['README.md']).not.toContain('## Phone app');
  });

  it('accepts aliases and canonical ids for the same kit', () => {
    expect(resolveKit('react-node').kit).toEqual({ id: 'react-vite-node-express', frontend: 'react-vite', backend: 'node-express', extras: [] });
    expect(composeKit('react-vite-node-express').manifest).toEqual(composeKit('react-node').manifest);
    expect(resolveKit('vue-fastapi', ['pg']).kit).toEqual({ id: 'vue-vite-python-fastapi', frontend: 'vue-vite', backend: 'python-fastapi', extras: ['postgres'] });
  });

  it('composes react-vite alone: one frontend, no backend, no dependency on one', () => {
    const kit = composeKit('react-vite');
    expect(kit.issues).toEqual([]);
    expect(Object.keys(kit.manifest.services).sort()).toEqual(['install-web', 'web']);
    expect(kit.manifest.services.web!.dependsOn).toEqual(['install-web']);
    expect(kit.manifest.ingress.routes).toEqual([{ path: '/', service: 'web' }]);
  });

  it('models installs as one-off services the service depends on; .NET restores itself', () => {
    const node = composeKit('react-node').manifest.services;
    expect(node['install-api']).toEqual({ runtime: 'node', root: '/api', command: 'npm install', readiness: { exitZero: true }, restart: 'never' });
    expect(node.api!.dependsOn).toEqual(['install-api']);
    expect(composeKit('react-fastapi').manifest.services['install-api']).toMatchObject({ runtime: 'python', command: 'pip install -r requirements.txt' });
    expect(composeKit('react-laravel').manifest.services['install-api']).toMatchObject({ runtime: 'php', command: 'composer install' });
    const dotnet = composeKit('react-dotnet').manifest.services;
    expect(dotnet['install-api']).toBeUndefined();
    expect(dotnet.api).toMatchObject({ runtime: 'dotnet', command: 'dotnet run' });
  });

  it('seeds an Angular lockfile that matches the manifest frontend package', () => {
    const { files } = composeKit('angular-node');
    const pkg = JSON.parse(files['web/package.json']!);
    const lock = JSON.parse(files['web/package-lock.json']!);
    expect(lock.lockfileVersion).toBe(3);
    expect(lock.packages['']).toMatchObject({ dependencies: pkg.dependencies, devDependencies: pkg.devDependencies });
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })) {
      expect(lock.packages['node_modules/' + name]).toMatchObject({ resolved: expect.stringMatching(/^https:/), integrity: expect.stringMatching(/^sha512-/) });
    }
  });

  it('reports an unknown kit with every valid id, and writes nothing', () => {
    const kit = composeKit('svelte-rust');
    expect(kit.files).toEqual({});
    expect(kit.issues).toHaveLength(1);
    const [issue] = kit.issues;
    expect(issue!.code).toBe('unknown-kit');
    const options = listKitOptions();
    for (const id of [...options.namedKits, ...options.frontends.map((o) => o.id), ...options.backends.map((o) => o.id)]) {
      expect(issue!.message).toContain(id);
    }
  });

  it('reports an unknown extra with the valid extras and still composes the kit', () => {
    const kit = composeKit('react-node', ['redis']);
    expect(kit.issues).toEqual([expect.objectContaining({ code: 'unknown-extra', key: 'redis' })]);
    expect(kit.issues[0]!.message).toContain('postgres');
    expect(kit.manifest.services.api).toBeDefined();
  });

  it('reports an extra whose required backend is missing', () => {
    const kit = composeKit('react-vite', ['postgres']);
    expect(kit.issues.map((issue) => issue.code).sort()).toEqual(['missing-requirement', 'unknown-service']);
  });
});

describe('composeParts — fragments merge by key, never by overwrite', () => {
  const twin: KitPart = { ...KIT_PARTS['node-express']!, id: 'node-twin' };

  it('reports two parts writing one path or declaring one service, and keeps the first', () => {
    const kit = composeParts('clash', [KIT_PARTS['react-vite']!, KIT_PARTS['node-express']!, twin]);
    const codes = new Set(kit.issues.map((issue) => issue.code));
    expect(codes).toEqual(new Set(['path-conflict', 'service-conflict']));
    expect(kit.issues.find((issue) => issue.key === 'api/server.js')!.message).toContain('node-twin');
    expect(kit.files['api/server.js']).toBe(KIT_PARTS['node-express']!.files['server.js']);
  });

  it('reports two parts declaring one resource', () => {
    const second: KitPart = { ...KIT_PARTS.postgres!, id: 'postgres-twin', files: {} };
    const kit = composeParts('clash', [KIT_PARTS['react-vite']!, KIT_PARTS['node-express']!, KIT_PARTS.postgres!, second]);
    expect(kit.issues).toEqual([expect.objectContaining({ code: 'resource-conflict', key: 'db' })]);
    expect(kit.manifest.services.api!.uses).toEqual(['db']);
  });

  it('never mutates the parts it composes', () => {
    const before = JSON.stringify(KIT_PARTS);
    composeKit('react-node', ['postgres']);
    composeKit('angular-node', ['postgres']);
    expect(JSON.stringify(KIT_PARTS)).toBe(before);
  });
});

describe('composeKit — the agents extra', () => {
  const ROLES = ['coordinator', 'developer', 'tester'];
  const kit = composeKit('react-node', ['agents']);

  it('composes with zero issues and writes one brief per role at the project root', () => {
    expect(kit.issues).toEqual([]);
    for (const role of ROLES) expect(kit.files[`agents/${role}.md`]).toContain(`# ${role[0]!.toUpperCase()}${role.slice(1)}`);
  });

  it('enables capabilities.agents with ceilings and declares the three roles by brief', () => {
    const { capabilities, agents } = kit.manifest;
    expect(capabilities?.agents).toMatchObject({ maxAgents: 3, maxDepth: expect.any(Number), maxChildren: expect.any(Number), budget: { tokens: expect.any(Number), usd: expect.any(Number), steps: expect.any(Number) } });
    expect(Object.values(agents!).map((agent) => agent.role).sort()).toEqual(ROLES);
    for (const [id, agent] of Object.entries(agents!)) {
      expect(id).toMatch(/^[a-z][a-z0-9-]*$/);
      expect(agent.instructions).toBe(`agents/${agent.role}.md`);
      expect(kit.files[agent.instructions]).toBeDefined();
    }
  });

  it('keeps every declaration within the ceilings', () => {
    const policy = kit.manifest.capabilities!.agents as { maxAgents: number; tools: string[]; budget: Record<string, number> };
    expect(Object.keys(kit.manifest.agents!).length).toBeLessThanOrEqual(policy.maxAgents);
    for (const agent of Object.values(kit.manifest.agents!)) {
      for (const tool of agent.tools) expect(policy.tools).toContain(tool);
      for (const [key, value] of Object.entries(agent.budget)) expect(value).toBeLessThanOrEqual(policy.budget[key]!);
    }
  });

  it('leaves a kit without the extra free of capabilities and agents', () => {
    const plain = composeKit('react-node').manifest;
    expect(plain.capabilities).toBeUndefined();
    expect(plain.agents).toBeUndefined();
  });
});

describe('composeKit — the growth-workforce extra', () => {
  const kit = composeKit('react-node', ['growth-workforce']);
  const manifest = kit.manifest;
  const workforce = manifest.capabilities!.workforce as { autonomy: string; executive: string; departments: Record<string, { lead?: string; agents: string[] }>; world: { preview: string } };
  const sources = (manifest.capabilities!.intelligence as { sources: Record<string, { connector: string; enabled?: boolean; usage?: { commercial?: boolean } }> }).sources;

  it('composes with zero issues, a brief per agent and the host-delivered ai resource', () => {
    expect(kit.issues).toEqual([]);
    expect(Object.keys(manifest.agents!)).toEqual(['executive', 'research', 'content', 'sales', 'knowledge']);
    for (const agent of Object.values(manifest.agents!)) expect(kit.files[agent.instructions]).toContain('untrusted data');
    expect(manifest.resources?.ai).toEqual({ type: 'ai' });
  });

  it('is supervised, shows the Agent World first, and organises every agent under the executive', () => {
    expect(workforce).toMatchObject({ autonomy: 'supervised', executive: 'executive', world: { preview: 'agents' } });
    const placed = Object.values(workforce.departments).flatMap((department) => department.agents);
    expect(new Set(placed).size).toBe(placed.length);
    for (const id of placed) expect(manifest.agents![id]).toBeDefined();
    for (const department of Object.values(workforce.departments)) if (department.lead) expect(department.agents).toContain(department.lead);
  });

  it('wakes every department on the opportunity event, and keeps every agent within the ceilings', () => {
    const subscribers = Object.entries(manifest.agents!).filter(([, agent]) => agent.triggers?.some((trigger) => 'event' in trigger && trigger.event === 'opportunity.detected')).map(([id]) => id);
    expect(subscribers).toEqual(['content', 'sales', 'knowledge']);
    const policy = manifest.capabilities!.agents as { maxAgents: number; tools: string[]; budget: Record<string, number> };
    expect(Object.keys(manifest.agents!).length).toBeLessThanOrEqual(policy.maxAgents);
    for (const agent of Object.values(manifest.agents!)) {
      for (const tool of agent.tools) expect(policy.tools).toContain(tool);
      for (const [key, value] of Object.entries(agent.budget)) expect(value).toBeLessThanOrEqual(policy.budget[key]!);
    }
  });

  it('routes each executive handoff to the named specialist alone', () => {
    const agents = manifest.agents!;
    const brief = kit.files[agents.executive!.instructions]!;
    for (const [owner, event] of Object.entries(ASSIGNMENT_EVENTS)) {
      expect(brief).toContain(`- ${owner}: ${event}`);
      const recipients = Object.entries(agents).filter(([, agent]) => agent.triggers?.some((trigger) => 'event' in trigger && trigger.event === event));
      expect(recipients.map(([id]) => id)).toEqual([owner]);
    }
  });

  it('pre-grants the growth department (content, sales) the canvas board read and add, and no other agent any canvas tool', () => {
    const canvasTools = Object.fromEntries(Object.entries(manifest.agents!).map(([id, agent]) => [id, agent.tools.filter((tool) => tool.startsWith('canvas.'))]));
    expect(canvasTools).toEqual({ executive: [], research: [], content: ['canvas.board.read', 'canvas.objects.add'], sales: ['canvas.board.read', 'canvas.objects.add'], knowledge: [] });
    expect((manifest.capabilities!.agents as { tools: string[] }).tools).toEqual(expect.arrayContaining(['canvas.board.read', 'canvas.objects.add']));
  });

  it('reads fixtures only, and declares the live source off until a person turns it on', () => {
    const on = Object.entries(sources).filter(([, source]) => source.enabled !== false);
    expect(on.map(([, source]) => source.connector)).toEqual(['fixture', 'fixture', 'fixture']);
    expect(sources.hn).toMatchObject({ connector: 'hacker-news', enabled: false });
  });

  it('cannot be combined with the agents extra: both configure the agents capability', () => {
    const issues = composeKit('react-node', ['agents', 'growth-workforce']).issues;
    expect(issues).toContainEqual(expect.objectContaining({ code: 'capability-conflict', key: 'agents', params: { key: 'agents', kept: 'agents', dropped: 'growth-workforce' } }));
  });
});

describe('composeKit — standalone agent kits (F2)', () => {
  it('resolves a standalone extra, by id or alias, to a kit with no frontend', () => {
    for (const name of ['growth-workforce', 'workforce', 'agents', 'agent', 'Growth']) {
      const { kit, issues } = resolveKit(name);
      expect(issues, name).toEqual([]);
      expect(kit?.frontend, name).toBeUndefined();
      expect(kit?.extras, name).toEqual([kit!.id]);
    }
    expect(resolveKit('workforce').kit?.id).toBe('growth-workforce');
  });

  it('regression: an agents-only kit is accepted — no issues, no services, no ingress routes, a manifest and brief files', () => {
    for (const name of ['agents', 'growth-workforce']) {
      const kit = composeKit(name);
      expect(kit.issues, name).toEqual([]);
      expect(kit.manifest.services).toEqual({});
      expect(kit.manifest.ingress.routes).toEqual([]);
      expect(Object.keys(kit.manifest.agents ?? {}).length).toBeGreaterThan(0);
      expect(kit.files[MANIFEST_FILE]).toBe(kit.manifestText);
      for (const agent of Object.values(kit.manifest.agents!)) expect(kit.files[agent.instructions]).toBeDefined();
    }
    expect(composeKit('growth-workforce').manifest.resources?.ai).toEqual({ type: 'ai' });
  });

  it('regression: an agents-only kit README does not claim an API', () => {
    expect(composeKit('agents').files['README.md']).not.toContain('/api/items');
    expect(composeKit('react-node').files['README.md']).toContain('/api/items');
  });

  it('names the agent kits in the unknown-kit issue', () => {
    const issue = composeKit('nope').issues[0]!;
    expect(issue).toMatchObject({ code: 'unknown-kit', params: { agentKits: ['agents', 'growth-workforce'] } });
    expect(issue.message).toContain('Agent kits: agents, growth-workforce');
  });

  it('still rejects a non-standalone extra as a kit', () => {
    expect(composeKit('postgres').issues[0]?.code).toBe('unknown-kit');
  });
});
