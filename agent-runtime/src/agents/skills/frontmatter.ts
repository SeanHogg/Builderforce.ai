import type { Skill } from "./native-loader.js";
import { parseFrontmatter as parseSkillFrontmatterBlock, splitSkillMarkdown } from "@builderforce/agent-skills";
import YAML from "yaml";
import { coerceFrontmatterValue } from "../../markdown/frontmatter.js";
import {
  getFrontmatterString,
  normalizeStringList,
  parseBuilderForceAgentsManifestInstallBase,
  parseFrontmatterBool,
  resolveBuilderForceAgentsManifestMetadata,
} from "../../shared/frontmatter.js";
import type {
  BuilderForceAgentsSkillMetadata,
  ParsedSkillFrontmatter,
  SkillEntry,
  SkillInstallSpec,
  SkillInvocationPolicy,
} from "./types.js";

/**
 * THE read of a SKILL.md's frontmatter on this runtime — the shared Agent Skills parser
 * with the full YAML parser. `null` when the file has no frontmatter block.
 */
export function readSkillFrontmatter(content: string): Record<string, unknown> | null {
  const split = splitSkillMarkdown(content);
  if (split.frontmatter === null) return null;
  return parseSkillFrontmatterBlock(split.frontmatter, (block) => YAML.parse(block));
}

/** The same frontmatter as flat strings (nested values JSON-encoded), for the manifest readers. */
export function parseFrontmatter(content: string): ParsedSkillFrontmatter {
  const result: ParsedSkillFrontmatter = {};
  for (const [rawKey, value] of Object.entries(readSkillFrontmatter(content) ?? {})) {
    const key = rawKey.trim();
    const coerced = key ? coerceFrontmatterValue(value) : undefined;
    if (coerced !== undefined) result[key] = coerced;
  }
  return result;
}

function parseInstallSpec(input: unknown): SkillInstallSpec | undefined {
  const parsed = parseBuilderForceAgentsManifestInstallBase(input, ["brew", "node", "go", "uv", "download"]);
  if (!parsed) {
    return undefined;
  }
  const { raw } = parsed;
  const spec: SkillInstallSpec = {
    kind: parsed.kind as SkillInstallSpec["kind"],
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
  const osList = normalizeStringList(raw.os);
  if (osList.length > 0) {
    spec.os = osList;
  }
  if (typeof raw.formula === "string") {
    spec.formula = raw.formula;
  }
  if (typeof raw.package === "string") {
    spec.package = raw.package;
  }
  if (typeof raw.module === "string") {
    spec.module = raw.module;
  }
  if (typeof raw.url === "string") {
    spec.url = raw.url;
  }
  if (typeof raw.archive === "string") {
    spec.archive = raw.archive;
  }
  if (typeof raw.extract === "boolean") {
    spec.extract = raw.extract;
  }
  if (typeof raw.stripComponents === "number") {
    spec.stripComponents = raw.stripComponents;
  }
  if (typeof raw.targetDir === "string") {
    spec.targetDir = raw.targetDir;
  }

  return spec;
}

export function resolveBuilderForceAgentsMetadata(
  frontmatter: ParsedSkillFrontmatter,
): BuilderForceAgentsSkillMetadata | undefined {
  const { attribution, manifest } = resolveBuilderForceAgentsManifestMetadata(
    frontmatter,
    parseInstallSpec,
  );
  if (!manifest) {
    // Attribution-only metadata when author info is present
    return attribution;
  }
  return {
    ...manifest.common,
    skillKey: getFrontmatterString(manifest.block, "skillKey"),
    primaryEnv: getFrontmatterString(manifest.block, "primaryEnv"),
  };
}

export function resolveSkillInvocationPolicy(
  frontmatter: ParsedSkillFrontmatter,
): SkillInvocationPolicy {
  return {
    userInvocable: parseFrontmatterBool(getFrontmatterString(frontmatter, "user-invocable"), true),
    disableModelInvocation: parseFrontmatterBool(
      getFrontmatterString(frontmatter, "disable-model-invocation"),
      false,
    ),
  };
}

export function resolveSkillKey(skill: Skill, entry?: SkillEntry): string {
  return entry?.metadata?.skillKey ?? skill.name;
}
