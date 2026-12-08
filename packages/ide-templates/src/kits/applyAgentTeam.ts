/**
 * `applyAgentTeam` — THE use case behind `workspace_add_agent_team` (VS Code) and
 * `canvas_add_agent_team` (web): add one agent team to an app, whether or not it has a manifest yet.
 * Pure, built on `addKitPart`; each host keeps only its I/O (reading the files named by
 * {@link agentTeamFiles}, writing `writes` then `manifestText`, wording the result).
 *
 * - A manifest exists: the team is merged into it. The manifest is returned ONLY when it changed
 *   (briefs that were merely missing leave it alone). A different agent, capability, resource or file
 *   is an issue and nothing may be written (`addKitPart`).
 * - No manifest: `baseManifest` (the host's detection of the app, so its services are kept) or a minimal
 *   v1 manifest is the base, and the manifest is always returned. The kit's README is never written.
 * - `agents` is the TEAM's agent ids, not the whole manifest's.
 */
import { addKitPart } from './addPart';
import { kitIssue, partFiles } from './compose';
import { findKitPart, listAgentTeamParts } from './registry';
import type { KitIssue } from './types';

export interface ApplyAgentTeamInput {
  /** The app's manifest text, or undefined when it has none. */
  manifestText: string | undefined;
  /** The base when there is no manifest (a detected one); a minimal v1 manifest when absent. */
  baseManifest?: Record<string, unknown>;
  /** The team's files as the app holds them, by project-relative path (see {@link agentTeamFiles}); undefined when absent. */
  existingFiles: Readonly<Record<string, string | undefined>>;
  /** A team id or alias. */
  team: string;
}

export interface ApplyAgentTeamResult {
  /** Non-empty ⇒ nothing may be written. */
  issues: KitIssue[];
  /** The manifest text is present but is not JSON, or not a JSON object: nothing was merged (`issues` is empty). */
  invalidManifest?: 'json' | 'object';
  /** Project-relative paths → content: the team's files that are missing. */
  writes: Record<string, string>;
  /** The manifest to write; only when it changed (always, when there was none). */
  manifestText?: string;
  /** The team's agent ids. */
  agents: string[];
  /** The team is already fully present. */
  unchanged: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (manifest: unknown): string => `${JSON.stringify(manifest, null, 2)}\n`;

/** The agent-team part for an id or alias; undefined when it is not an agent team. */
function teamPart(team: string) {
  const part = findKitPart(team, 'extra');
  return part && listAgentTeamParts().some((candidate) => candidate.id === part.id) ? part : undefined;
}

/** The project-relative files a team writes, for the host to read before calling {@link applyAgentTeam}. Empty for an unknown team. */
export function agentTeamFiles(team: string): string[] {
  const part = teamPart(team);
  return part ? Object.keys(partFiles(part)) : [];
}

export function applyAgentTeam(input: ApplyAgentTeamInput): ApplyAgentTeamResult {
  const part = teamPart(input.team);
  // An unknown (or non-team) id: `unknown-extra`, listing the teams.
  if (!part) {
    const extras = listAgentTeamParts().map((candidate) => candidate.id);
    return { issues: [kitIssue('unknown-extra', input.team, { extra: input.team, extras })], writes: {}, agents: [], unchanged: false };
  }
  const agents = Object.keys(part.manifest.agents ?? {});

  let base: Record<string, unknown>;
  if (input.manifestText === undefined) {
    base = input.baseManifest ?? { version: 1, name: 'app', services: {} };
  } else {
    let parsed: unknown;
    try { parsed = JSON.parse(input.manifestText); } catch { return { issues: [], invalidManifest: 'json', writes: {}, agents, unchanged: false }; }
    if (!isRecord(parsed)) return { issues: [], invalidManifest: 'object', writes: {}, agents, unchanged: false };
    base = parsed;
  }

  const result = addKitPart({ manifest: base, existingFiles: input.existingFiles }, part.id);
  if (result.issues.length > 0) return { issues: result.issues, writes: {}, agents, unchanged: false };

  const hadManifest = input.manifestText !== undefined;
  const changed = !hadManifest || JSON.stringify(result.manifest) !== JSON.stringify(base);
  return {
    issues: [],
    writes: result.writes,
    ...(changed ? { manifestText: text(result.manifest) } : {}),
    agents,
    unchanged: hadManifest && result.unchanged,
  };
}
