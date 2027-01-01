import { homedir } from "node:os";
import { join } from "node:path";
import { promises as fs } from "node:fs";
import * as vscode from "vscode";
import type { LocalAgentOption } from "@seanhogg/builderforce-brain-embedded";
import { acpCommand } from "../acp/agentRuntimeSettings";
import { hostLog } from "../host/hostLog";
import { findOnPath, type PathLookup } from "./binaryOnPath";
import { spawnSpec } from "./launchCommand";
import { builtInAgents } from "./localAgentCatalog";
import type { LocalAgentDefinition, ResolvedLocalAgent } from "./localAgentTypes";
import { mergeAgentDefinitions } from "./mergeAgentDefinitions";

/** The settings sections whose change can change which agents exist or whether they are installed. */
const WATCHED_SECTIONS = ["builderforce.agents", "builderforce.agentRuntime"] as const;
const USER_AGENTS_SECTION = "builderforce";
const USER_AGENTS_KEY = "agents.acp";

/** What the registry reads from the machine; replaced in tests. */
export interface LocalAgentRegistryPorts {
  builtIns(): LocalAgentDefinition[];
  /** The raw `builderforce.agents.acp` value (validated by `mergeAgentDefinitions`). */
  userEntries(): unknown;
  lookup: PathLookup;
  /** The Windows command interpreter (`%ComSpec%`). */
  comSpec?: string;
}

/** A file test that treats a missing path as "no" and reports any other failure. */
async function isFile(candidate: string): Promise<boolean> {
  try {
    return (await fs.stat(candidate)).isFile();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTDIR") hostLog(`[local agents] cannot stat ${candidate}: ${String(error)}`);
    return false;
  }
}

export function machineRegistryPorts(): LocalAgentRegistryPorts {
  return {
    builtIns: () => builtInAgents(acpCommand(), vscode.l10n.t("BuilderForce runtime")),
    userEntries: () => vscode.workspace.getConfiguration(USER_AGENTS_SECTION).get<unknown>(USER_AGENTS_KEY),
    lookup: { env: process.env, platform: process.platform, isFile },
    ...(process.env.ComSpec ? { comSpec: process.env.ComSpec } : {}),
  };
}

interface Detected {
  definition: LocalAgentDefinition;
  /** Set when the agent can run. */
  resolved?: ResolvedLocalAgent;
  /** Why it cannot (translated). */
  detail?: string;
}

/**
 * The local ACP agents this machine can run: the built-ins merged with the person's `builderforce.agents.acp`, each checked against
 * PATH (both its own CLI and the command that launches it). Detection is cached and redone when the settings change or on `refresh()`.
 */
export class LocalAgentRegistry implements vscode.Disposable {
  private detected: Promise<Detected[]> | undefined;
  private readonly changed = new vscode.EventEmitter<void>();
  private readonly subscription: vscode.Disposable;
  /** Fires when the set of agents or their availability may have changed. */
  readonly onDidChange = this.changed.event;

  constructor(private readonly ports: LocalAgentRegistryPorts = machineRegistryPorts()) {
    this.subscription = vscode.workspace.onDidChangeConfiguration((e) => {
      if (WATCHED_SECTIONS.some((section) => e.affectsConfiguration(section))) this.refresh();
    });
  }

  /** Forget what was detected (an install since the last look) and tell the listeners to read again. */
  refresh(): void {
    this.detected = undefined;
    this.changed.fire();
  }

  /** The agents as the composer offers them. */
  async list(): Promise<LocalAgentOption[]> {
    return (await this.detect()).map(({ definition, resolved, detail }) => ({
      id: definition.id,
      label: definition.label,
      available: resolved !== undefined,
      ...(detail ? { detail } : {}),
    }));
  }

  /** The agent ready to spawn, or undefined when it is unknown or cannot run here. */
  async resolve(id: string): Promise<ResolvedLocalAgent | undefined> {
    return (await this.detect()).find((d) => d.definition.id === id)?.resolved;
  }

  /** Why an agent cannot run (translated), for the error a run reports; undefined when it can or is unknown. */
  async unavailableDetail(id: string): Promise<string | undefined> {
    return (await this.detect()).find((d) => d.definition.id === id)?.detail;
  }

  /** The configured definition of an agent (sign-in remedies name its CLI), whether or not it can run. */
  async definition(id: string): Promise<LocalAgentDefinition | undefined> {
    return (await this.detect()).find((d) => d.definition.id === id)?.definition;
  }

  dispose(): void {
    this.subscription.dispose();
    this.changed.dispose();
  }

  private detect(): Promise<Detected[]> {
    this.detected ??= this.scan();
    return this.detected;
  }

  private async scan(): Promise<Detected[]> {
    const definitions = mergeAgentDefinitions(this.ports.builtIns(), this.ports.userEntries(), hostLog);
    return Promise.all(definitions.map((definition) => this.check(definition)));
  }

  private async check(definition: LocalAgentDefinition): Promise<Detected> {
    const { lookup } = this.ports;
    const own = await findOnPath(definition.detectBin, lookup)
      ?? (definition.homeBin ? await findOnPath(join(homedir(), definition.homeBin), lookup) : undefined);
    if (!own) return { definition, detail: vscode.l10n.t('"{0}" was not found on PATH', definition.detectBin) };
    const launcher = definition.launch.command === definition.detectBin ? own : await findOnPath(definition.launch.command, lookup);
    if (!launcher) return { definition, detail: vscode.l10n.t('"{0}" was not found on PATH (it starts this agent)', definition.launch.command) };
    try {
      const spawn = spawnSpec(launcher, definition.launch.args, lookup.platform, this.ports.comSpec);
      return { definition, resolved: { id: definition.id, label: definition.label, detectBin: definition.detectBin, executable: own, spawn, env: definition.env } };
    } catch (error) {
      hostLog(`[local agents] ${definition.id} cannot be launched: ${String(error)}`);
      return { definition, detail: vscode.l10n.t("Its launch arguments cannot be passed through cmd.exe safely") };
    }
  }
}
