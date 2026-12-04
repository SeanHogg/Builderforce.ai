import { describe, expect, it } from 'vitest';
import type { DetectorFindings } from '../types';
import { DETECTOR_BY_ID } from './index';

interface Fixture {
  id: string;
  path: string;
  lookalike: string;
  content: string;
  expected: Partial<DetectorFindings>;
}

const fixtures: readonly Fixture[] = [
  {
    id: 'wrangler',
    path: 'wrangler.toml',
    lookalike: 'examples/wrangler.toml',
    content: 'kv_namespaces = [{ id = "cache" }]\n# secret DEPLOY_TOKEN',
    expected: {
      services: [expect.objectContaining({ kind: 'worker', ports: [8787] })],
      bindings: [{ name: 'cache', kind: 'kv', required: true }],
      secrets: [{ name: 'DEPLOY_TOKEN', required: true }],
    },
  },
  {
    id: 'vite-config',
    path: 'vite.config.mts',
    lookalike: 'vite.config.mts.bak',
    content: 'export default { server: { port: 4200 } }',
    expected: { services: [expect.objectContaining({ id: 'vite', kind: 'spa', ports: [4200], outputDir: 'dist' })] },
  },
  {
    id: 'next-config',
    path: 'next.config.mjs',
    lookalike: 'next.config.cjs',
    content: 'import auth from "next-auth"; export default auth({});',
    expected: {
      services: [expect.objectContaining({ id: 'next', kind: 'spa', ports: [3000], outputDir: '.next' })],
      bindings: [{ name: 'AUTH', kind: 'auth', required: false }],
    },
  },
  {
    id: 'expo-config',
    path: 'app.json',
    lookalike: 'app.example.json',
    content: '{"expo":{"scheme":"workshop"}}',
    expected: {
      services: [expect.objectContaining({ id: 'expo', kind: 'mobile-expo', ports: [8081] })],
      vars: [expect.objectContaining({ name: 'EXPO_SCHEME', defaultValue: 'workshop' })],
    },
  },
  {
    id: 'capacitor-config',
    path: 'capacitor.config.json',
    lookalike: 'capacitor.config.example.json',
    content: '{"appId":"com.example.workshop","webDir":"dist"}',
    expected: { services: [expect.objectContaining({ id: 'capacitor', kind: 'mobile-capacitor', buildCommand: 'npx cap sync' })] },
  },
  {
    id: 'prisma-schema',
    path: 'prisma/schema.prisma',
    lookalike: 'prisma/schema.prisma.example',
    content: 'datasource db {\n  provider = "sqlite"\n  url = env("DATABASE_URL")\n}',
    expected: {
      database: expect.objectContaining({ engine: 'sqlite', migrationCommand: 'npx prisma migrate deploy', migrationsPath: 'prisma/migrations' }),
    },
  },
  {
    id: 'github-workflows',
    path: '.github/workflows/build.yaml',
    lookalike: '.github/workflows/README.md',
    content: 'name: CI\non: push\njobs: {}',
    expected: { sources: expect.objectContaining({ githubWorkflows: true }) },
  },
  {
    id: 'drizzle-config',
    path: 'drizzle.config.mts',
    lookalike: 'drizzle.config.mts.bak',
    content: 'export default { driver: "neon", out: "./db/migrations" };',
    expected: { database: expect.objectContaining({ engine: 'neon', migrationsPath: './db/migrations' }) },
  },
  {
    id: 'dockerfile',
    path: 'Dockerfile.dev',
    lookalike: 'Dockerfile.notes',
    content: 'FROM node:22-alpine\nEXPOSE 8080',
    expected: { services: [expect.objectContaining({ id: 'container', kind: 'container', ports: [8080] })] },
  },
  {
    id: 'env-example',
    path: '.env.example.production',
    lookalike: '.env.production',
    content: '# application settings\nFEATURE_FLAG=on\nAPI_TOKEN=\n',
    expected: {
      vars: [expect.objectContaining({ name: 'FEATURE_FLAG', defaultValue: 'on' })],
      secrets: [expect.objectContaining({ name: 'API_TOKEN', required: true })],
    },
  },
];

describe('configuration detectors', () => {
  it('runs a Capacitor app’s web dev server on its framework’s port', () => {
    const detect = DETECTOR_BY_ID.get('capacitor-config')!.detect;
    const config: [string, string] = ['capacitor.config.json', '{}'];
    expect(detect(new Map([config, ['package.json', '{"dependencies":{"react":"19.0.0"}}']])))
      .toMatchObject({ services: [{ devCommand: 'npm run dev', ports: [5173] }] });
    expect(detect(new Map([config]))).toMatchObject({ services: [{ devCommand: 'npm run dev', ports: [3000] }] });
    // An Ionic Angular app declares only a start script.
    expect(detect(new Map([config, ['package.json', '{"scripts":{"start":"ng serve"}}']])))
      .toMatchObject({ services: [{ devCommand: 'npm start' }] });
  });

  it.each(fixtures)('$id extracts its configured settings', ({ id, path, content, expected }) => {
    const detect = DETECTOR_BY_ID.get(id)!.detect;
    expect(detect(new Map([[path, content]]))).toMatchObject(expected);
  });

  it.each(fixtures)('$id ignores lookalike files', ({ id, lookalike, content }) => {
    const detect = DETECTOR_BY_ID.get(id)!.detect;
    expect(detect(new Map([[lookalike, content]]))).toEqual(detect(new Map()));
  });
});
