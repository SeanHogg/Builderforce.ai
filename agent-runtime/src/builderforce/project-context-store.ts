import fs from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import {
  ARCHITECTURE_FILE,
  CONTEXT_FILE,
  GOVERNANCE_FILE,
  RULES_FILE,
  readProjectFile,
  resolveBuilderForceAgentsDir,
} from "./project-dir.js";
import type { ProjectContext, ProjectRules } from "./types.js";

/**
 * Update specific fields in context.yaml without overwriting unrelated data.
 */
export async function updateProjectContextFields(
  projectRoot: string,
  updates: Partial<ProjectContext>,
): Promise<void> {
  const dir = resolveBuilderForceAgentsDir(projectRoot);
  const raw = await readProjectFile(projectRoot, CONTEXT_FILE);
  const existing = parseYaml(raw) as ProjectContext;
  const updated: ProjectContext = { ...existing, ...updates };
  await fs.writeFile(dir.contextPath, stringifyYaml(updated), "utf-8");
}

/**
 * Load project context from .builderForceAgents directory
 */
export async function loadProjectContext(projectRoot: string): Promise<ProjectContext | null> {
  try {
    const content = await readProjectFile(projectRoot, CONTEXT_FILE);
    return parseYaml(content) as ProjectContext;
  } catch {
    return null;
  }
}

/**
 * Save project context to .builderForceAgents directory
 */
export async function saveProjectContext(
  projectRoot: string,
  context: ProjectContext,
): Promise<void> {
  const dir = resolveBuilderForceAgentsDir(projectRoot);
  await fs.mkdir(path.dirname(dir.contextPath), { recursive: true });
  await fs.writeFile(dir.contextPath, stringifyYaml(context), "utf-8");
}

/**
 * Load project rules from .builderForceAgents directory
 */
export async function loadProjectRules(projectRoot: string): Promise<ProjectRules | null> {
  try {
    const content = await readProjectFile(projectRoot, RULES_FILE);
    return parseYaml(content) as ProjectRules;
  } catch {
    return null;
  }
}

/**
 * Save project rules to .builderForceAgents directory
 */
export async function saveProjectRules(projectRoot: string, rules: ProjectRules): Promise<void> {
  const dir = resolveBuilderForceAgentsDir(projectRoot);
  await fs.mkdir(path.dirname(dir.rulesPath), { recursive: true });
  await fs.writeFile(dir.rulesPath, stringifyYaml(rules), "utf-8");
}

export async function loadProjectGovernance(projectRoot: string): Promise<string | null> {
  try {
    return await readProjectFile(projectRoot, GOVERNANCE_FILE);
  } catch {
    return null;
  }
}

/**
 * Load project architecture documentation
 */
export async function loadProjectArchitecture(projectRoot: string): Promise<string | null> {
  try {
    return await readProjectFile(projectRoot, ARCHITECTURE_FILE);
  } catch {
    return null;
  }
}
