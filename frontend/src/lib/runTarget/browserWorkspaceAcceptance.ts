/**
 * Whether the `browser` RunTarget can run THIS workspace — judged from its files: the v1 manifest's browser environment
 * (services, agents, schedule, egress, resource budget, child environments) when it has one, else the detected or stored
 * blueprint. Split out of `browserRunTarget.ts`, which starts what this accepts.
 */
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import { PREVIEW_DEFAULT_EGRESS } from '@seanhogg/builderforce-webcontainers/preview-headers';
import { MANIFEST_READ_PATHS, readResourceBudget, previewNetworkIssue } from '@builderforce/app-detect/manifest';
import type { VirtualFileSystem } from '@seanhogg/builderforce-webcontainers';
import { PER_APP_PREVIEW_ORIGINS } from '@/lib/browserRuntime/previewRuntimeOptions';
import { angularPreviewServices } from './angularPreviewServices';
import { acceptBlueprintInBrowser, acceptSpecInBrowser, type BrowserAcceptance } from './browserAcceptance';
import type { RunContext, RunFiles } from './runTarget';

/** Unreadable paths named in a decline before "+N more". */
const UNREADABLE_SHOWN = 5;

export function unreadableDetail(paths: string[]): string {
  const shown = paths.slice(0, UNREADABLE_SHOWN).join(', ');
  return paths.length > UNREADABLE_SHOWN ? `${shown} (+${paths.length - UNREADABLE_SHOWN})` : shown;
}

export async function acceptWorkspace(
  blueprint: AppBlueprint | null,
  projectId: string,
  files: RunFiles['files'],
  projectFiles?: VirtualFileSystem,
  loadDetectionFiles?: RunContext['loadFiles'],
): Promise<BrowserAcceptance> {
  const manifestPath = MANIFEST_READ_PATHS.find((path) => Object.hasOwn(files, path));
  if (process.env.NEXT_RUNTIME || !manifestPath) return acceptBlueprintInBrowser(blueprint, projectFiles);

  const { describeManifestIssue, environmentsOf, parseManifest, resolveEnvironment, resolveStatePolicy, toApplicationSpec } =
    await import('@seanhogg/builderforce-webcontainers-core/manifest');
  const { manifest, issues } = parseManifest(files[manifestPath]!);
  const parseError = issues.find((issue) => issue.severity === 'error');
  if (parseError) return { ok: false, code: 'invalidSpec', detail: describeManifestIssue(parseError) };
  if (!manifest) return acceptBlueprintInBrowser(blueprint, projectFiles);

  // The canvas has no environment selector. Use the first declared browser environment.
  const browser = Object.entries(environmentsOf(manifest)).find(([, environment]) => environment?.target === 'browser');
  if (!browser) {
    return {
      ok: false,
      code: 'invalidSpec',
      detail: describeManifestIssue({ code: 'invalid-value', path: 'environments', severity: 'error', detail: 'No browser environment is declared.' }),
    };
  }
  const environmentManifest = resolveEnvironment(manifest, browser[0]).manifest ?? manifest;
  // State management is opt-out: the browser environment's `capabilities.state` (default durable).
  const state = resolveStatePolicy(environmentManifest);
  // The app's own agents run as a workforce in this run (`lib/workforce`), provisioned from the environment's manifest.
  const declared = environmentManifest.agents;
  const agents = declared && typeof declared === 'object' && Object.keys(declared).length > 0
    ? { manifest: environmentManifest as unknown as NonNullable<Extract<BrowserAcceptance, { ok: true }>['agents']>['manifest'], environment: browser[0], durable: state.checkpoints === 'durable' }
    : undefined;
  const denied = previewNetworkIssue(manifest, browser[0], PREVIEW_DEFAULT_EGRESS);
  if (denied) return { ok: false, code: 'invalidSpec', detail: describeManifestIssue(denied) };
  const { budget, issue: budgetIssue } = readResourceBudget(manifest);
  if (budgetIssue) return { ok: false, code: 'invalidSpec', detail: budgetIssue };
  const withBudget = async (accepted: BrowserAcceptance): Promise<BrowserAcceptance> => {
    if (!accepted.ok) return accepted;
    let tree;
    if ('children' in manifest) {
      if (!PER_APP_PREVIEW_ORIGINS) return { ok: false, code: 'runtimeUnavailable', detail: 'children require isolated preview origins' };
      const sources = await loadDetectionFiles?.();
      if (sources?.unreadable.length) return { ok: false, code: 'noFiles', detail: unreadableDetail(sources.unreadable) };
      try {
        const { planEnvironmentTree } = await import('./childEnvironmentPlan');
        tree = planEnvironmentTree(manifest, sources?.files ?? files, projectId);
      } catch (error) {
        return { ok: false, code: 'invalidSpec', detail: error instanceof Error ? error.message : String(error) };
      }
    }
    return {
      ...accepted, state,
      ...(typeof manifest.name === 'string' && manifest.name ? { name: manifest.name } : {}),
      environment: { name: browser[0], tier: browser[1]?.tier ?? 'non-production' },
      ...(agents ? { agents } : {}), ...(budget ? { resourceBudget: budget } : {}), ...(tree ? { tree } : {}),
    };
  };
  if (manifest.services !== undefined) {
    const result = toApplicationSpec(manifest, browser[0], { projectId });
    const error = result.issues.find((issue) => issue.severity === 'error');
    if (!result.spec) return { ok: false, code: 'invalidSpec', ...(error ? { detail: describeManifestIssue(error) } : {}) };
    const scheduled = resolveEnvironment(manifest, browser[0]).manifest;
    const jobs = scheduled?.jobs && Object.keys(scheduled.jobs).length ? scheduled.jobs : undefined;
    // The agents' `triggers.cron` fire on the same schedule as the jobs (the workforce binds what an agent fire does).
    const cronAgents = scheduled?.agents && Object.values(scheduled.agents).some((agent) => agent?.triggers?.some((trigger) => 'cron' in trigger))
      ? scheduled.agents
      : undefined;
    const schedule = jobs || cronAgents
      ? { ...(jobs ? { jobs } : {}), ...(cronAgents ? { agents: cronAgents } : {}), environment: browser[0] }
      : undefined;
    if (schedule?.jobs) {
      const { browserJobIssue } = await import('./browserJobs');
      const detail = browserJobIssue(schedule.jobs, result.spec);
      if (detail) return { ok: false, code: 'serviceDeclined', detail };
    }
    const declined = result.declined[0];
    if (declined) return { ok: false, code: 'serviceDeclined', detail: `${declined.id}: ${declined.reason}` };
    const services = angularPreviewServices(result.spec.services, files).map((service) => service.runtime === 'python-training'
      ? { ...service, runtime: 'python', type: 'training' as const }
      : service);
    const accepted = acceptSpecInBrowser({ ...result.spec, services }, projectFiles, { agentsOnly: agents !== undefined });
    if (!accepted.ok) return accepted;
    const previewServices = new Set(result.spec.ingress?.routes.map((route) => route.serviceId));
    return withBudget({ ...accepted, previewServices, schedule });
  }

  // Partial v1 manifests still augment detected or stored services.
  const { applyOverrides, detectApp } = await import('@builderforce/app-detect');
  const detection = await loadDetectionFiles?.();
  if (detection?.unreadable.length) return { ok: false, code: 'noFiles', detail: unreadableDetail(detection.unreadable) };
  const sources = new Map(Object.entries(detection?.files ?? files));
  sources.set(manifestPath, JSON.stringify(manifest));
  const { blueprint: detected } = detectApp(sources, { projectId: blueprint?.projectId });
  const workspaceBlueprint = blueprint && detected.services.length === 0
    ? applyOverrides(blueprint, detected.overrides)
    : detected;
  return withBudget(acceptBlueprintInBrowser(workspaceBlueprint, projectFiles));
}
