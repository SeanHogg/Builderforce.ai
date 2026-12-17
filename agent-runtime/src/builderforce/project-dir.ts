import fs from "node:fs/promises";
import path from "node:path";
import { MEMORY_SESSION_DIR } from "@seanhogg/builderforce-memory/workspace";
import { logCaughtError } from "../logger.js";
import { PERSONAS_SUBDIR } from "./personas.js";

export const BUILDERFORCE_AGENTS_DIR = ".builderforce";
/** Shared PRD "working document" — the WIP file the first agent drafts and
 *  downstream agents read/extend. Lives at the repo root so it's a visible,
 *  committable deliverable. */
export const PRD_FILE = "PRD.md";

/** Absolute path to the shared PRD working document for a project. */
export function resolvePrdPath(projectRoot: string): string {
  return path.join(projectRoot, PRD_FILE);
}
export const CONTEXT_FILE = "context.yaml";
export const ARCHITECTURE_FILE = "architecture.md";
export const RULES_FILE = "rules.yaml";
export const GOVERNANCE_FILE = "governance.md";
export const WORKSPACE_STATE_FILE = "workspace-state.json";
export const SKILLS_DIR = "skills";
/**
 * The SHORT-TERM memory directory (per-run/session notes, git-ignored), relative to `.builderforce/`.
 * Its layout is owned by the published workspace manifest, never spelled here.
 */
export const MEMORY_DIR = MEMORY_SESSION_DIR;
export const SESSIONS_DIR = "sessions";

export type BuilderForceAgentsDirectory = {
  root: string;
  contextPath: string;
  architecturePath: string;
  rulesPath: string;
  governancePath: string;
  skillsDir: string;
  memoryDir: string;
  sessionsDir: string;
  /** Project-scoped persona/role plugins: .builderforce/personas/ */
  personasDir: string;
};

/** The pre-consolidation project dir. Read-only fallback (and ignore-list entry); never written. */
export const LEGACY_PROJECT_DIR = ".builderForceAgents";

/** Write path of a file under the ONE project dir (`.builderforce`). */
export function projectDirPath(projectRoot: string, ...segments: string[]): string {
  return path.join(projectRoot, BUILDERFORCE_AGENTS_DIR, ...segments);
}

/**
 * Read a file from the project dir. When it is missing under `.builderforce` but present under the
 * legacy `.builderForceAgents`, it is read from there and copied forward once (best effort), so the
 * next read — and every write — lives in `.builderforce`. Rejects with the ENOENT when neither exists.
 */
export async function readProjectFile(projectRoot: string, ...segments: string[]): Promise<string> {
  const current = projectDirPath(projectRoot, ...segments);
  try {
    return await fs.readFile(current, "utf-8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      throw err;
    }
    const legacy = path.join(projectRoot, LEGACY_PROJECT_DIR, ...segments);
    let content: string;
    try {
      content = await fs.readFile(legacy, "utf-8");
    } catch {
      throw err;
    }
    try {
      await fs.mkdir(path.dirname(current), { recursive: true });
      await fs.copyFile(legacy, current, fs.constants.COPYFILE_EXCL);
    } catch (err) {
      logCaughtError("builderforce", err, "debug", "copy legacy project file forward");
    }
    return content;
  }
}

/**
 * Resolve the .builderforce directory for a project
 */
export function resolveBuilderForceAgentsDir(projectRoot: string): BuilderForceAgentsDirectory {
  const root = path.join(projectRoot, BUILDERFORCE_AGENTS_DIR);
  return {
    root,
    contextPath: path.join(root, CONTEXT_FILE),
    architecturePath: path.join(root, ARCHITECTURE_FILE),
    rulesPath: path.join(root, RULES_FILE),
    governancePath: path.join(root, GOVERNANCE_FILE),
    skillsDir: path.join(root, SKILLS_DIR),
    memoryDir: path.join(root, MEMORY_DIR),
    sessionsDir: path.join(root, SESSIONS_DIR),
    personasDir: path.join(root, PERSONAS_SUBDIR),
  };
}

/**
 * Check if a project has been initialized with builderForceAgents
 */
export async function isBuilderForceAgentsProject(projectRoot: string): Promise<boolean> {
  const dir = resolveBuilderForceAgentsDir(projectRoot);
  try {
    const stat = await fs.stat(dir.root);
    return stat.isDirectory();
  } catch {
    return false;
  }
}
