import { previewNetworkIssue, readChildRoots, readResourceBudget } from "@builderforce/app-detect/manifest";
import { describeManifestIssue, environmentsOf, parseManifest } from "@seanhogg/builderforce-webcontainers-core/manifest";
import { locateManifest } from "@seanhogg/builderforce-webcontainers/manifest";
import { PREVIEW_DEFAULT_EGRESS } from "@seanhogg/builderforce-webcontainers/preview-headers";
import type { ComposerCommandText } from "@builderforce/composer-commands";
import type { LaunchRequest } from "./launch";

/** The refusals worded in the editor's language (`labels.ts`). */
export type AdmitLaunchText = Pick<ComposerCommandText, "launchCannotScheduleJob" | "launchCannotIsolateChildren" | "launchCannotReserveBudget">;

/** Validate the exact v1 text the launcher will consume, including its selected environment. */
export async function admitLaunchManifest(request: LaunchRequest, text: AdmitLaunchText): Promise<LaunchRequest> {
  const manifestText = request.manifestText ?? (await locateManifest(request.projectDir)).text;
  if (manifestText === null) return request;
  const { manifest, issues } = parseManifest(manifestText);
  const error = issues.find((issue) => issue.severity === "error");
  if (error) throw new Error(describeManifestIssue(error));
  if (!manifest) return request;
  const environments = Object.entries(environmentsOf(manifest));
  const selected = request.environment ?? (environments.find(([, env]) => env?.target === "browser") ?? environments[0])?.[0];
  const denied = previewNetworkIssue(manifest, selected ?? "", PREVIEW_DEFAULT_EGRESS);
  if (denied) throw new Error(describeManifestIssue(denied));
  const job = Object.keys(manifest.jobs ?? {})[0];
  if (job) throw new Error(text.launchCannotScheduleJob(job));
  const children = readChildRoots(manifest);
  if (children.issue) throw new Error(children.issue);
  if (children.roots && Object.keys(children.roots).length) throw new Error(text.launchCannotIsolateChildren);
  const resources = readResourceBudget(manifest);
  if (resources.issue) throw new Error(resources.issue);
  if (resources.budget) throw new Error(text.launchCannotReserveBudget);
  return { ...request, manifestText };
}
