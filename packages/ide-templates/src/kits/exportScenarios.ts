/**
 * One validation scenario per starter kit, for running every kit on a LOCAL runtime build
 * (builderforce-webcontainers' scenario harness) without publishing anything.
 *
 * The kits stay owned by this package: the list is `listStarterKits()` and each entry's
 * `value` goes through `composeKit` — exactly what the `/starter-kit` executor does
 * (`composeKit(kitId, extras)`), with no extras. Nothing here lists a kit or copies a file.
 */
import { MANIFEST_PATH } from '@builderforce/app-detect/manifest';
import { composeKit } from './compose';
import { listStarterKits } from './registry';

export interface KitScenario {
  /** The kit's id (`react-node`, `growth-workforce`): also the folder it is exported to. */
  name: string;
  label: string;
  /** Every file of the composed kit, project-relative, including `.builderforce/builderforce.json`. */
  files: Record<string, string>;
  /** The environment to run: the first one targeting the browser; absent when the kit declares none. */
  environment?: string;
  /** The service ids of the composed manifest. */
  expectServices: string[];
  /** Compose issues the kit still carries (the kit is included regardless; the caller surfaces them). */
  issues: string[];
}

/** One `scenarios.json` entry: the contract builderforce-webcontainers' harness reads (`dir` is relative to the index). */
export interface ScenarioIndexEntry {
  name: string;
  label: string;
  dir: string;
  environment?: string;
  expect: { services: string[] };
}

/** The first environment of a manifest that targets the browser, or undefined when it declares none. */
export function browserEnvironmentOf(environments: Record<string, { target?: string }> | undefined): string | undefined {
  return Object.entries(environments ?? {}).find(([, env]) => env.target === 'browser')?.[0];
}

/** The `scenarios.json` content for `scenarios`: each kit exported to the folder named after it. */
export function scenarioIndex(scenarios: readonly KitScenario[]): ScenarioIndexEntry[] {
  return scenarios.map(({ name, label, environment, expectServices }) => ({
    name,
    label,
    dir: name,
    ...(environment ? { environment } : {}),
    expect: { services: expectServices },
  }));
}

/** Every starter kit, composed, sorted by name. Throws (naming the kit) when a kit does not compose to a manifest. */
export function kitScenarios(): KitScenario[] {
  return listStarterKits()
    .map(({ value, label }): KitScenario => {
      const composed = composeKit(value);
      if (!composed.files[MANIFEST_PATH]) {
        const why = composed.issues.map((issue) => issue.message).join(' ') || 'no manifest was written';
        throw new Error(`Starter kit "${value}" did not compose: ${why}`);
      }
      const environment = browserEnvironmentOf(composed.manifest.environments);
      return {
        name: value,
        label,
        files: composed.files,
        ...(environment ? { environment } : {}),
        expectServices: Object.keys(composed.manifest.services),
        issues: composed.issues.map((issue) => issue.message),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
