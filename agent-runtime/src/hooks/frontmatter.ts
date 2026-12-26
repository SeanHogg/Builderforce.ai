import { parseFrontmatterBlock } from "../markdown/frontmatter.js";
import {
  getFrontmatterString,
  normalizeStringList,
  parseBuilderForceAgentsManifestInstallBase,
  parseFrontmatterBool,
  resolveBuilderForceAgentsManifestMetadata,
} from "../shared/frontmatter.js";
import type {
  BuilderForceAgentsHookMetadata,
  HookEntry,
  HookInstallSpec,
  HookInvocationPolicy,
  ParsedHookFrontmatter,
} from "./types.js";

export function parseFrontmatter(content: string): ParsedHookFrontmatter {
  return parseFrontmatterBlock(content);
}

function parseInstallSpec(input: unknown): HookInstallSpec | undefined {
  const parsed = parseBuilderForceAgentsManifestInstallBase(input, ["bundled", "npm", "git"]);
  if (!parsed) {
    return undefined;
  }
  const { raw } = parsed;
  const spec: HookInstallSpec = {
    kind: parsed.kind as HookInstallSpec["kind"],
  };

  if (parsed.id) {
    spec.id = parsed.id;
  }
  if (parsed.label) {
    spec.label = parsed.label;
  }
  if (parsed.bins) {
    spec.bins = parsed.bins;
  }
  if (typeof raw.package === "string") {
    spec.package = raw.package;
  }
  if (typeof raw.repository === "string") {
    spec.repository = raw.repository;
  }

  return spec;
}

export function resolveBuilderForceAgentsMetadata(
  frontmatter: ParsedHookFrontmatter,
): BuilderForceAgentsHookMetadata | undefined {
  const { attribution, manifest } = resolveBuilderForceAgentsManifestMetadata(
    frontmatter,
    parseInstallSpec,
  );
  if (!manifest) {
    return attribution ? { ...attribution, events: [] } : undefined;
  }
  return {
    ...manifest.common,
    hookKey: getFrontmatterString(manifest.block, "hookKey"),
    export: getFrontmatterString(manifest.block, "export"),
    events: normalizeStringList(manifest.block.events),
  };
}

export function resolveHookInvocationPolicy(
  frontmatter: ParsedHookFrontmatter,
): HookInvocationPolicy {
  return {
    enabled: parseFrontmatterBool(getFrontmatterString(frontmatter, "enabled"), true),
  };
}

export function resolveHookKey(hookName: string, entry?: HookEntry): string {
  return entry?.metadata?.hookKey ?? hookName;
}
