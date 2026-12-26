import JSON5 from "json5";
import { LEGACY_MANIFEST_KEYS, MANIFEST_KEY } from "../compat/legacy-names.js";
import { parseBooleanValue } from "../utils/boolean.js";

export function normalizeStringList(input: unknown): string[] {
  if (!input) {
    return [];
  }
  if (Array.isArray(input)) {
    return input.map((value) => String(value).trim()).filter(Boolean);
  }
  if (typeof input === "string") {
    return input
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
  }
  return [];
}

export function getFrontmatterString(
  frontmatter: Record<string, unknown>,
  key: string,
): string | undefined {
  const raw = frontmatter[key];
  return typeof raw === "string" ? raw : undefined;
}

export function parseFrontmatterBool(value: string | undefined, fallback: boolean): boolean {
  const parsed = parseBooleanValue(value);
  return parsed === undefined ? fallback : parsed;
}

export function resolveBuilderForceAgentsManifestBlock(params: {
  frontmatter: Record<string, unknown>;
  key?: string;
}): Record<string, unknown> | undefined {
  const raw = getFrontmatterString(params.frontmatter, params.key ?? "metadata");
  if (!raw) {
    return undefined;
  }

  try {
    const parsed = JSON5.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return undefined;
    }

    const manifestKeys = [MANIFEST_KEY, ...LEGACY_MANIFEST_KEYS];
    for (const key of manifestKeys) {
      const candidate = (parsed as Record<string, unknown>)[key];
      if (candidate && typeof candidate === "object") {
        return candidate as Record<string, unknown>;
      }
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export type BuilderForceAgentsManifestRequires = {
  bins: string[];
  anyBins: string[];
  env: string[];
  config: string[];
  /** Names of other SKILLs this skill depends on (resolved cross-skill). */
  skills: string[];
};

function resolveBuilderForceAgentsManifestRequires(
  metadataObj: Record<string, unknown>,
): BuilderForceAgentsManifestRequires | undefined {
  const requiresRaw =
    typeof metadataObj.requires === "object" && metadataObj.requires !== null
      ? (metadataObj.requires as Record<string, unknown>)
      : undefined;
  if (!requiresRaw) {
    return undefined;
  }
  return {
    bins: normalizeStringList(requiresRaw.bins),
    anyBins: normalizeStringList(requiresRaw.anyBins),
    env: normalizeStringList(requiresRaw.env),
    config: normalizeStringList(requiresRaw.config),
    skills: normalizeStringList(requiresRaw.skills),
  };
}

function resolveBuilderForceAgentsManifestInstall<T>(
  metadataObj: Record<string, unknown>,
  parseInstallSpec: (input: unknown) => T | undefined,
): T[] {
  const installRaw = Array.isArray(metadataObj.install) ? (metadataObj.install as unknown[]) : [];
  return installRaw
    .map((entry) => parseInstallSpec(entry))
    .filter((entry): entry is T => Boolean(entry));
}

function resolveBuilderForceAgentsManifestOs(
  metadataObj: Record<string, unknown>,
): string[] {
  return normalizeStringList(metadataObj.os);
}

/** Author fields kept in the top-level frontmatter, outside the metadata block. */
type ManifestAttribution = { author?: string; authorUrl?: string; license?: string };

/** The metadata fields a skill and a hook share, plus the raw `block` for the fields only one of them has. */
type BuilderForceAgentsManifestMetadata<TInstall> = {
  /** Undefined when the frontmatter names no author, author URL or license. */
  attribution?: ManifestAttribution;
  /** Undefined when there is no valid metadata block. `common` repeats the author fields as written. */
  manifest?: {
    block: Record<string, unknown>;
    common: ManifestAttribution & {
      always?: boolean;
      emoji?: string;
      homepage?: string;
      os?: string[];
      requires?: BuilderForceAgentsManifestRequires;
      install?: TInstall[];
    };
  };
};

export function resolveBuilderForceAgentsManifestMetadata<TInstall>(
  frontmatter: Record<string, unknown>,
  parseInstallSpec: (input: unknown) => TInstall | undefined,
): BuilderForceAgentsManifestMetadata<TInstall> {
  const authorFields: ManifestAttribution = {
    author: getFrontmatterString(frontmatter, "author"),
    authorUrl: getFrontmatterString(frontmatter, "author-url"),
    license: getFrontmatterString(frontmatter, "license"),
  };
  const attribution = Object.values(authorFields).some(Boolean) ? authorFields : undefined;

  const block = resolveBuilderForceAgentsManifestBlock({ frontmatter });
  if (!block) {
    return { attribution };
  }
  const install = resolveBuilderForceAgentsManifestInstall(block, parseInstallSpec);
  const os = resolveBuilderForceAgentsManifestOs(block);
  return {
    attribution,
    manifest: {
      block,
      common: {
        ...authorFields,
        always: typeof block.always === "boolean" ? block.always : undefined,
        emoji: getFrontmatterString(block, "emoji"),
        homepage: getFrontmatterString(block, "homepage"),
        os: os.length > 0 ? os : undefined,
        requires: resolveBuilderForceAgentsManifestRequires(block),
        install: install.length > 0 ? install : undefined,
      },
    },
  };
}

export type ParsedBuilderForceAgentsManifestInstallBase = {
  raw: Record<string, unknown>;
  kind: string;
  id?: string;
  label?: string;
  bins?: string[];
};

export function parseBuilderForceAgentsManifestInstallBase(
  input: unknown,
  allowedKinds: readonly string[],
): ParsedBuilderForceAgentsManifestInstallBase | undefined {
  if (!input || typeof input !== "object") {
    return undefined;
  }
  const raw = input as Record<string, unknown>;
  const kindRaw =
    typeof raw.kind === "string" ? raw.kind : typeof raw.type === "string" ? raw.type : "";
  const kind = kindRaw.trim().toLowerCase();
  if (!allowedKinds.includes(kind)) {
    return undefined;
  }

  const spec: ParsedBuilderForceAgentsManifestInstallBase = {
    raw,
    kind,
  };
  if (typeof raw.id === "string") {
    spec.id = raw.id;
  }
  if (typeof raw.label === "string") {
    spec.label = raw.label;
  }
  const bins = normalizeStringList(raw.bins);
  if (bins.length > 0) {
    spec.bins = bins;
  }
  return spec;
}
