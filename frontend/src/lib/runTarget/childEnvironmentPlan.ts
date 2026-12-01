import { MANIFEST_READ_PATHS, previewNetworkIssue, readChildRoots, readResourceBudget, type ResourceBudget } from '@builderforce/app-detect/manifest';
import { narrowChildPolicy } from '@seanhogg/builderforce-webcontainers-core';
import {
  describeManifestIssue, environmentsOf, parseManifest, toApplicationSpec,
  type AgentsPolicy, type AppManifest,
} from '@seanhogg/builderforce-webcontainers-core/manifest';
import type { ApplicationSpec } from '@seanhogg/builderforce-webcontainers/app';
import { acceptSpecInBrowser } from './browserAcceptance';

export interface ChildEnvironment {
  name: string;
  files: Record<string, string>;
  spec: ApplicationSpec;
  budget: ResourceBudget;
  children: ChildEnvironment[];
}
export interface EnvironmentTree {
  files: Record<string, string>;
  children: ChildEnvironment[];
}

function fail(path: string, reason: string): never { throw new Error(path + ' (' + reason + ')'); }
const has = (o: object | undefined, k: string) => !!o && Object.hasOwn(o, k);

export function planEnvironmentTree(manifest: AppManifest, files: Record<string, string>, projectId: string,
  policy = manifest.capabilities?.agents as AgentsPolicy | undefined): EnvironmentTree {
  const { roots, issue } = readChildRoots(manifest);
  if (issue) throw new Error(issue);
  if (!roots) return { files, children: [] };
  if (!has(manifest.capabilities, 'child-runtimes') || !policy) fail('children', 'capabilities.child-runtimes and agents are required');
  const entries = Object.entries(roots);
  if (policy.maxChildren === undefined || entries.length > policy.maxChildren) fail('children', 'maxChildren');
  if (entries.length && !policy.maxDepth) fail('children', 'maxDepth');
  const parent = readResourceBudget(manifest).budget;
  if (!parent) fail('children', 'parent resourceBudget is required');
  const available = { ...parent };
  const mounts = Object.values(roots).map(root => root + '/');
  if (Object.keys(files).some(path => path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..'))) {
    fail('children', 'workspace files need canonical relative paths');
  }
  const children = entries.map(([name, root]): ChildEnvironment => {
    const prefix = root + '/';
    const childFiles = Object.fromEntries(Object.entries(files).filter(([path]) => path.startsWith(prefix)).map(([path, data]) => [path.slice(prefix.length), data]));
    const path = MANIFEST_READ_PATHS.find(key => Object.hasOwn(childFiles, key));
    if (!path) fail(prefix, 'missing child manifest');
    const parsed = parseManifest(childFiles[path]!);
    const error = parsed.issues.find(issue => issue.severity === 'error');
    if (error || !parsed.manifest) fail(prefix + path, error ? describeManifestIssue(error) : 'v1 manifest required');
    const child = parsed.manifest;
    const narrowed = narrowChildPolicy(policy, child.capabilities?.agents);
    if (!narrowed.policy) fail(prefix + path, describeManifestIssue(narrowed.issues[0]!));
    for (const key of Object.keys(child.capabilities ?? {})) {
      if (!has(manifest.capabilities, key) || !['agents','child-runtimes'].includes(key)) fail(prefix + path, 'child capability ' + key);
    }
    // Guest processes use isolated origins and receive no parent model, secret or network grants.
    if (['egress', 'setup', 'cdnPins', 'startPage'].some(key => has(child, key)) || Object.keys(child.agents ?? {}).length) {
      fail(prefix + path, 'unsupported child privileges or setup');
    }
    if (Object.keys(child.resources ?? {}).length || Object.keys(child.jobs ?? {}).length) fail(prefix + path, 'unsupported child resource or job');
    const budget = readResourceBudget(child).budget;
    if (!budget) fail(prefix + path, 'child resourceBudget required');
    for (const key of Object.keys(available) as (keyof ResourceBudget)[]) {
      available[key] -= budget[key];
      if (available[key] < 0) fail(prefix + path, 'parent resourceBudget.' + key);
    }
    const environment = Object.entries(environmentsOf(child)).find(([, value]) => value.target === 'browser');
    if (!environment) fail(prefix + path, 'browser environment required');
    const denied = previewNetworkIssue(child, environment[0], []);
    if (denied) fail(prefix + path, describeManifestIssue(denied));
    const converted = toApplicationSpec(child, environment[0], { projectId: projectId + '/' + name });
    if (!converted.spec || converted.declined.length || converted.issues.some(issue => issue.severity === 'error')) fail(prefix + path, 'unsupported child service');
    if (converted.spec.services.some(s => s.runtime !== 'node' || s.type !== 'application')) fail(prefix + path, 'nested host supports Node applications');
    const supported = acceptSpecInBrowser(converted.spec);
    if (!supported.ok) fail(prefix + path, supported.detail ?? supported.code);
    const tree = planEnvironmentTree(child, childFiles, projectId + '/' + name, narrowed.policy);
    return { name, ...tree, spec: converted.spec, budget };
  });
  const parentFiles = Object.fromEntries(Object.entries(files).filter(([path]) => !mounts.some(root => path.startsWith(root))));
  return { files: parentFiles, children };
}
