/** Read root Wrangler Worker configuration into the shared application blueprint. */
import type { AppBinding, AppBlueprint, AppService, BindingKind, BlueprintSourceFlags } from '@builderforce/creation-canvas-contract';
import { BINDING_KINDS, SERVICE_KINDS } from '@builderforce/creation-canvas-contract';
import { escapeRegExp } from '../pathGlob';
import type { AppDetector } from '../types';
import { tomlArrayTables, tomlRootText, tomlString, tomlStringArrays, tomlTables } from './minimalToml';

function workerService(): AppService {
  return {
    id: 'main',
    kind: SERVICE_KINDS.WORKER,
    rootDir: '.',
    packageManager: 'npm',
    installCommand: 'npm install',
    devCommand: 'npx wrangler dev',
    buildCommand: 'npx wrangler deploy',
    startCommand: 'npx wrangler dev',
    verifyCommand: null,
    outputDir: 'dist',
    ports: [8787],
    envVars: [],
    isPrimary: true,
  };
}

const SIMPLE_BINDINGS: readonly (readonly [table: string, inline: string, kind: BindingKind])[] = [
  ['kv_namespaces', 'kv_namespaces', BINDING_KINDS.KV],
  ['r2_buckets', 'r2_buckets', BINDING_KINDS.R2],
  ['d1_databases', 'd1_databases', BINDING_KINDS.D1],
  ['queues.producers', 'queues', BINDING_KINDS.QUEUE],
];
const QUOTED = String.raw`"(?:[^"\\]|\\.)*"|'[^']*'`;

/** Keep the earlier shorthand forms in addition to standard Wrangler table arrays. */
function inlineArray(text: string, key: string, prefix = String.raw`(?:^|\n)\s*`): string {
  return new RegExp(String.raw`${prefix}${escapeRegExp(key)}\s*=\s*\[((?:${QUOTED}|[^\]"'])*)\]`).exec(text)?.[1] ?? '';
}

function inlineFields(text: string): Map<string, string> {
  const fields = new RegExp(String.raw`(?:^|,)\s*([A-Za-z0-9_-]+)\s*=\s*(${QUOTED})\s*(?=,|$)`, 'g');
  return new Map(Array.from(text.matchAll(fields), (match) => [match[1]!, match[2]!]));
}

function inlineRows(text: string): Map<string, string>[] {
  const table = new RegExp(String.raw`\{((?:${QUOTED}|[^{}"'])*)\}`, 'g');
  return Array.from(text.matchAll(table), (match) => inlineFields(match[1]!));
}

function namedBinding(row: ReadonlyMap<string, string>, kind: BindingKind): AppBinding[] {
  const name = tomlString(row.get('binding')) ?? tomlString(row.get('id'));
  return name ? [{ name, kind, required: true }] : [];
}

function durableBinding(row: ReadonlyMap<string, string>): AppBinding[] {
  const className = tomlString(row.get('class_name')) ?? tomlString(row.get('class'));
  const name = tomlString(row.get('name')) ?? className;
  return name && className ? [{ name, kind: BINDING_KINDS.DURABLE_OBJECT, className, required: true }] : [];
}

function workerBindings(content: string, tables: ReturnType<typeof tomlTables>): AppBinding[] {
  const arrayTables = tomlArrayTables(content);
  const rootText = tomlRootText(content);
  const bindings = SIMPLE_BINDINGS.flatMap(([table, inline, kind]) => [
    ...(arrayTables.get(table) ?? []).flatMap((row) => namedBinding(row, kind)),
    ...inlineRows(inlineArray(rootText, inline)).flatMap((row) => namedBinding(row, kind)),
  ]);
  const topLevel = tables.get('');
  bindings.push(
    ...(arrayTables.get('durable_objects.bindings') ?? []).flatMap(durableBinding),
    ...inlineRows(inlineArray(topLevel?.get('durable_objects') ?? '', 'bindings', String.raw`[{,]\s*`)).flatMap(durableBinding),
  );

  const ai = tomlString(tables.get('ai')?.get('binding'))
    ?? tomlString(inlineFields((topLevel?.get('ai') ?? '').replace(/^\{\s*|\s*\}$/g, '')).get('binding'));
  if (ai) bindings.push({ name: ai, kind: BINDING_KINDS.AI, required: false });
  for (const row of arrayTables.get('vectorize') ?? []) {
    const name = tomlString(row.get('binding'));
    if (name) bindings.push({ name, kind: BINDING_KINDS.VECTORIZE, required: false });
  }

  const crons = tomlStringArrays(content, 'crons', 'triggers');
  const inlineCrons = inlineArray(topLevel?.get('triggers') ?? '', 'crons', String.raw`[{,]\s*`);
  if (inlineCrons) crons.push(...tomlStringArrays('crons = [' + inlineCrons + ']', 'crons'));
  if (crons.length > 0) bindings.push({ name: 'CRON', kind: BINDING_KINDS.CRON, cron: crons.join(','), required: false });
  return bindings;
}

export function detectFromWrangler(content: string): Partial<AppBlueprint> {
  const tables = tomlTables(content);
  const root = tables.get('');
  const bindings = workerBindings(content, tables);
  const inlineVars = inlineFields((root?.get('vars') ?? '').replace(/^\{\s*|\s*\}$/g, ''));
  const vars = [...(tables.get('vars') ?? inlineVars)].flatMap(([name, raw]) => {
    const defaultValue = tomlString(raw);
    return defaultValue === undefined ? [] : [{ name, defaultValue }];
  });
  const secrets = Array.from(content.matchAll(/^\s*#\s*secret\s+(\w+)/gm),
    (match) => ({ name: match[1]!, required: true }));

  return {
    sources: { wranglerToml: true } as BlueprintSourceFlags,
    overrides: null,
    ...(tomlString(root?.get('main')) || bindings.length > 0 ? { services: [workerService()] } : {}),
    bindings,
    vars,
    secrets,
  };
}

export const wranglerDetector: AppDetector = {
  id: 'wrangler',
  name: 'Cloudflare Wrangler',
  reads: ['wrangler.toml', 'wrangler.jsonc'],
  detect(files) {
    const content = files.get('wrangler.toml') || files.get('wrangler.jsonc');
    return content ? detectFromWrangler(content) : {};
  },
};
