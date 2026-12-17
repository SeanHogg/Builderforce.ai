import { findLocalAgent, LOCAL_AGENT_CATALOG, type LocalAgentCatalogEntry } from "@builderforce/local-agent-catalog";
import { anthropicFamilyAliases } from "@builderforce/model-catalog";
import type { BuilderForceAgentsConfig } from "../config/config.js";
import type { CliBackendConfig } from "../config/types.js";
import {
  CLI_FRESH_WATCHDOG_DEFAULTS,
  CLI_RESUME_WATCHDOG_DEFAULTS,
} from "./cli-watchdog-defaults.js";
import { findNormalizedProviderValue, normalizeProviderId } from "./model-selection.js";

export type ResolvedCliBackend = {
  id: string;
  config: CliBackendConfig;
};

/**
 * The Claude Code CLI takes a FAMILY word for `--model` (`opus` = that family's newest),
 * so every spelling of every release maps onto its family — derived from the one
 * release list (`@builderforce/model-catalog` `ANTHROPIC_RELEASES`), not spelled out here. Only the families the CLI
 * documents a word for; any other Claude id is passed through as the full id.
 */
const CLI_MODEL_FAMILIES: ReadonlySet<string> = new Set(["opus", "sonnet", "haiku"]);
const CLAUDE_MODEL_ALIASES: Record<string, string> = Object.fromEntries(
  Object.entries(anthropicFamilyAliases()).filter(([, family]) => CLI_MODEL_FAMILIES.has(family)),
);

function defaultReliability() {
  return {
    watchdog: {
      fresh: { ...CLI_FRESH_WATCHDOG_DEFAULTS },
      resume: { ...CLI_RESUME_WATCHDOG_DEFAULTS },
    },
  };
}

/** The one-shot Claude Code CLI mode for existing CLI configurations. */
const LEGACY_CLAUDE_CLI_BACKEND: CliBackendConfig = {
  command: "claude",
  args: ["-p", "--output-format", "json", "--dangerously-skip-permissions"],
  resumeArgs: [
    "-p",
    "--output-format",
    "json",
    "--dangerously-skip-permissions",
    "--resume",
    "{sessionId}",
  ],
  output: "json",
  input: "arg",
  modelArg: "--model",
  modelAliases: CLAUDE_MODEL_ALIASES,
  sessionArg: "--session-id",
  sessionMode: "always",
  sessionIdFields: ["session_id", "sessionId", "conversation_id", "conversationId"],
  systemPromptArg: "--append-system-prompt",
  systemPromptMode: "append",
  systemPromptWhen: "first",
  clearEnv: ["ANTHROPIC_API_KEY", "ANTHROPIC_API_KEY_OLD"],
  reliability: defaultReliability(),
  serialize: true,
};

/** The one-shot `codex exec` mode for existing CLI configurations. */
const LEGACY_CODEX_CLI_BACKEND: CliBackendConfig = {
  command: "codex",
  args: ["exec", "--json", "--color", "never", "--sandbox", "read-only", "--skip-git-repo-check"],
  resumeArgs: [
    "exec",
    "resume",
    "{sessionId}",
    "--color",
    "never",
    "--sandbox",
    "read-only",
    "--skip-git-repo-check",
  ],
  output: "jsonl",
  resumeOutput: "text",
  input: "arg",
  modelArg: "--model",
  sessionIdFields: ["thread_id"],
  sessionMode: "existing",
  imageArg: "--image",
  imageMode: "repeat",
  reliability: defaultReliability(),
  serialize: true,
};

/** The runtime's historic backend ids, mapped to the catalog agent they now launch by default. */
const LEGACY_BACKENDS = new Map([
  ["claude-cli", { catalogId: "claude-code", cli: LEGACY_CLAUDE_CLI_BACKEND }],
  ["codex-cli", { catalogId: "codex", cli: LEGACY_CODEX_CLI_BACKEND }],
]);

function acpBackendFor(entry: LocalAgentCatalogEntry): CliBackendConfig {
  return {
    protocol: "acp",
    command: entry.launch.command,
    args: [...entry.launch.args],
    reliability: defaultReliability(),
    serialize: true,
  };
}

/**
 * Use the catalog for unconfigured agents and explicit ACP overrides. An override with
 * `protocol: "cli"` or no protocol keeps the pre-catalog CLI behavior. Only `claude-cli`
 * and `codex-cli` have CLI defaults. Other commands keep their own arguments.
 */
function builtInBackend(normalized: string, override?: CliBackendConfig): CliBackendConfig | undefined {
  const legacy = LEGACY_BACKENDS.get(normalized);
  if (override && override.protocol !== "acp") {
    return legacy?.cli;
  }
  const entry = findLocalAgent(legacy?.catalogId ?? normalized);
  return entry ? acpBackendFor(entry) : undefined;
}

function normalizeBackendKey(key: string): string {
  return normalizeProviderId(key);
}

function mergeBackendConfig(base: CliBackendConfig, override?: CliBackendConfig): CliBackendConfig {
  if (!override) {
    return { ...base };
  }
  const baseFresh = base.reliability?.watchdog?.fresh ?? {};
  const baseResume = base.reliability?.watchdog?.resume ?? {};
  const overrideFresh = override.reliability?.watchdog?.fresh ?? {};
  const overrideResume = override.reliability?.watchdog?.resume ?? {};
  return {
    ...base,
    ...override,
    args: override.args ?? base.args,
    env: { ...base.env, ...override.env },
    modelAliases: { ...base.modelAliases, ...override.modelAliases },
    clearEnv: Array.from(new Set([...(base.clearEnv ?? []), ...(override.clearEnv ?? [])])),
    sessionIdFields: override.sessionIdFields ?? base.sessionIdFields,
    sessionArgs: override.sessionArgs ?? base.sessionArgs,
    resumeArgs: override.resumeArgs ?? base.resumeArgs,
    reliability: {
      ...base.reliability,
      ...override.reliability,
      watchdog: {
        ...base.reliability?.watchdog,
        ...override.reliability?.watchdog,
        fresh: {
          ...baseFresh,
          ...overrideFresh,
        },
        resume: {
          ...baseResume,
          ...overrideResume,
        },
      },
    },
  };
}

export function resolveCliBackendIds(cfg?: BuilderForceAgentsConfig): Set<string> {
  const ids = new Set<string>(
    [...LEGACY_BACKENDS.keys(), ...LOCAL_AGENT_CATALOG.map((a) => a.id)].map(normalizeBackendKey),
  );
  const configured = cfg?.agents?.defaults?.cliBackends ?? {};
  for (const key of Object.keys(configured)) {
    ids.add(normalizeBackendKey(key));
  }
  return ids;
}

export function resolveCliBackendConfig(
  provider: string,
  cfg?: BuilderForceAgentsConfig,
): ResolvedCliBackend | null {
  const normalized = normalizeBackendKey(provider);
  const configured = cfg?.agents?.defaults?.cliBackends ?? {};
  const override = findNormalizedProviderValue(configured, normalized);

  const base = builtInBackend(normalized, override);
  if (base) {
    const merged = mergeBackendConfig(base, override);
    const command = merged.command?.trim();
    return command ? { id: normalized, config: { ...merged, command } } : null;
  }

  if (!override) {
    return null;
  }
  const command = override.command?.trim();
  if (!command) {
    return null;
  }
  return { id: normalized, config: { ...override, command } };
}
