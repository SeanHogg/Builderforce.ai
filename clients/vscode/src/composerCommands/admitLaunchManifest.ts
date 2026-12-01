import { previewNetworkIssue } from "@builderforce/app-detect/manifest";
import { describeManifestIssue, environmentsOf, parseManifest } from "@seanhogg/builderforce-webcontainers-core/manifest";
import { locateManifest } from "@seanhogg/builderforce-webcontainers/manifest";
import { PREVIEW_DEFAULT_EGRESS } from "@seanhogg/builderforce-webcontainers/preview-headers";
import type { LaunchRequest } from "./launch";

/** Validate the exact v1 text the launcher will consume, including its selected environment. */
export async function admitLaunchManifest(request: LaunchRequest): Promise<LaunchRequest> {
  const text = request.manifestText ?? (await locateManifest(request.projectDir)).text;
  if (text === null) return request;
  const { manifest, issues } = parseManifest(text);
  const error = issues.find((issue) => issue.severity === "error");
  if (error) throw new Error(describeManifestIssue(error));
  if (!manifest) return request;
  const environments = Object.entries(environmentsOf(manifest));
  const selected = request.environment ?? (environments.find(([, env]) => env?.target === "browser") ?? environments[0])?.[0];
  const denied = previewNetworkIssue(manifest, selected ?? "", PREVIEW_DEFAULT_EGRESS);
  if (denied) throw new Error(describeManifestIssue(denied));
  return { ...request, manifestText: text };
}
