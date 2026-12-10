/**
 * Whether the browser runtime can run a blueprint — decided by the runtime's OWN
 * accept checks (`acceptsNodeService`, `acceptsPgliteService`, `acceptsPythonService`,
 * `acceptsPhpService`, `acceptsDotnetService`, `acceptsRustService`, `acceptsMobileWebService`, `validateSpec`) and its own decline wording
 * (`NODE_DECLINED_COMMANDS`), never a second list of what the browser can run.
 * Runtimes are a table, not branches: a new browser runtime is one entry.
 *
 * Some declines need the project's files — Python requirements with native-only
 * packages (`psycopg2`, `torch` …), a composer.json needing what php-wasm lacks
 * (`ext-pgsql`, a PHP version) — so the check takes them when the caller has them
 * (the start does); without them it judges the services alone. PHP is judged against the
 * PHP the preview runtime boots (`PREVIEW_PHP_OPTIONS`), not the package default; Python
 * against what the runtime's Python boots with (`previewPythonOptions.ts`: `torch`/`peft`
 * provided, training services enabled). A shell
 * line's Python / PHP commands (`pip install … && python app.py`) are judged by their own
 * runtime as well as by the shell's.
 */
import type { AppBlueprint } from '@builderforce/creation-canvas-contract';
import type { VirtualFileSystem } from '@seanhogg/builderforce-webcontainers';
import {
  acceptsDotnetService,
  acceptsMobileWebService,
  acceptsNodeService,
  acceptsPgliteService,
  acceptsPhpService,
  acceptsPythonService,
  acceptsRustService,
  acceptsValkeyService,
  describeIssue,
  expectedPlatform,
  NODE_DECLINED_COMMANDS,
  validateSpec,
  type Acceptance as ServiceAcceptance,
  type ApplicationSpec,
  type ServiceSpec,
} from '@seanhogg/builderforce-webcontainers/app';
import { PREVIEW_PHP_OPTIONS } from '@/lib/browserRuntime/previewPhpOptions';
import { PREVIEW_PYTHON_PROVIDES, PREVIEW_PYTHON_TRAINING } from '@/lib/browserRuntime/previewPythonOptions';
import { acceptanceProbe, mapBlueprint, shellRuntimeProbes } from './blueprintToApplicationSpec';
import type { Acceptance } from './runTarget';

/** A runtime provider's accept check: the service, and the project's files when known. */
export type BrowserAccepts = (service: ServiceSpec, files?: VirtualFileSystem) => ServiceAcceptance;

/** The PHP the preview runtime runs — derived from the SAME options object it boots with. */
const PREVIEW_PHP_PLATFORM = expectedPlatform({ php: PREVIEW_PHP_OPTIONS });

/** The browser's runtime providers' accept checks, by `ServiceSpec.runtime`. */
export const BROWSER_RUNTIMES: Readonly<Record<string, BrowserAccepts>> = {
  node: acceptsNodeService,
  pglite: acceptsPgliteService,
  valkey: acceptsValkeyService,
  // What the torch extension provides is never declined; training services run where the runtime boots with training.
  python: (service, files) => acceptsPythonService(service, files, PREVIEW_PYTHON_PROVIDES, PREVIEW_PYTHON_TRAINING),
  php: (service, files) => acceptsPhpService(service, files, PREVIEW_PHP_PLATFORM),
  dotnet: acceptsDotnetService,
  rust: acceptsRustService,
  expo: (service) => acceptsMobileWebService('expo', service),
  capacitor: (service) => acceptsMobileWebService('capacitor', service),
};

/** Runtimes with no browser provider whose reason the runtime already words, by the command it names. */
const RUNTIME_DECLINED_AS: Readonly<Record<string, string>> = { workerd: 'wrangler', docker: 'docker' };

export type BrowserAcceptance =
  | {
      ok: true;
      spec: ApplicationSpec;
      resourceBudget?: import('@builderforce/app-detect/manifest').ResourceBudget;
      tree?: import('./childEnvironmentPlan').EnvironmentTree;
      state?: import('./previewState').PreviewStatePolicy;
      /** The environment's cron triggers: its `jobs` and its agents' `triggers.cron` (`prepareBrowserSchedule`). */
      schedule?: { jobs?: import('./browserJobs').BrowserJobs; agents?: import('./browserJobs').BrowserScheduledAgents; environment: string };
      previewServices?: ReadonlySet<string>;
      /** The application's own name (the manifest's `name`), when it declares one. */
      name?: string;
      /** The manifest environment this run is (name and tier), when a manifest chose one. */
      environment?: { name: string; tier: 'production' | 'non-production' };
      /** The browser environment's manifest when it declares agents: what a workforce is provisioned from. */
      agents?: { manifest: import('@builderforce/agent-workforce/browser').BrowserWorkforceHost['manifest']; environment: string; durable: boolean };
    }
  | Exclude<Acceptance, { ok: true }>;

function noProvider(service: ServiceSpec): string {
  const reason = NODE_DECLINED_COMMANDS[RUNTIME_DECLINED_AS[service.runtime] ?? ''];
  return `${service.id}: ${reason ?? service.runtime}`;
}

/** The spec to run, or the first reason the browser cannot run it (judged on `files` too, when given). */
export function acceptBlueprintInBrowser(blueprint: AppBlueprint | null, files?: VirtualFileSystem): BrowserAcceptance {
  if (!blueprint || blueprint.services.length === 0) return { ok: false, code: 'noBlueprint' };
  const { spec, declined } = mapBlueprint(blueprint);
  // A service whose port had to move but whose command cannot be told so never runs on the wrong port.
  if (declined[0]) return { ok: false, code: 'serviceDeclined', detail: declined[0] };
  return acceptSpecInBrowser(spec, files);
}

/**
 * Judge canonical manifest specs and mapped blueprints against the same providers.
 * `agentsOnly`: the manifest declares agents, so an app with no services still runs: its agents are the app.
 */
export function acceptSpecInBrowser(spec: ApplicationSpec, files?: VirtualFileSystem, options: { agentsOnly?: boolean } = {}): BrowserAcceptance {
  if (spec.services.length === 0 && !options.agentsOnly) return { ok: false, code: 'noBlueprint' };
  for (const service of spec.services) {
    const accepts = BROWSER_RUNTIMES[service.runtime];
    const code = service.type === 'database' ? 'databaseDeclined' : 'serviceDeclined';
    if (!accepts) return { ok: false, code, detail: noProvider(service) };
    const verdict = accepts(acceptanceProbe(service), files);
    if (!verdict.ok) return { ok: false, code, detail: verdict.reason };
    // A shell line's Python / PHP commands are judged by their own runtime too (its file checks included).
    for (const probe of shellRuntimeProbes(service)) {
      const shelled = BROWSER_RUNTIMES[probe.runtime]?.(probe, files);
      if (shelled && !shelled.ok) return { ok: false, code, detail: shelled.reason };
    }
  }
  const issues = validateSpec(spec);
  if (issues.length > 0) return { ok: false, code: 'invalidSpec', detail: describeIssue(issues[0]!) };
  return { ok: true, spec };
}
