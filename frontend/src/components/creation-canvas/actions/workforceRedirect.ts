import type { CreationObjectKind } from '../types';
import { AGENT_TEAM_TOOL } from '@/lib/canvasAgentTeamTool';

/**
 * Where a request for an AI WORKFORCE goes, instead of hand-built `agent` cards.
 *
 * Measured 2026-12-08: "create an agent workforce" made 7 `canvas_add_object` calls (a team
 * and six agents), 6 connects and an arrange - 118 s - and left every agent "Needs setup"
 * with no instructions, because the kinds whose NAMES match the request beat the tool that
 * actually builds a runnable workforce, `canvas_add_agent_team`. Same family as
 * `canvasGameToolRedirect`: a misroute, answered by naming the tool that works.
 *
 * HEURISTIC (request-first, documented so it can be tested). The request is the in-flight
 * turn's text, never the composer draft. It is a WORKFORCE request when it says workforce,
 * agent/AI team|crew|squad, team of agents, a creation verb beside "AI agents" (create/build/make/add/set up/spin up/hire, within three words), or a count of agents
 * ("three agents"). A bare "agent" or "agents" is not enough.
 * - kind `team`: redirected on a workforce request unless it carries a `participants` roster.
 *   "Add a Marketing team card" is a people team and is never redirected.
 * - kind `agent`: redirected on a workforce request whatever its fields, so the whole team is
 *   built ONE way. One agent card asked for by name is still allowed.
 * - ESCAPE HATCH: when `canvas_add_agent_team` already failed this turn, the card goes
 *   through with a warning that names the failure, rather than leaving the user nothing.
 */
export const CANVAS_AGENT_TEAM_TOOL = AGENT_TEAM_TOOL;

const WORKFORCE_REQUEST = new RegExp([
  String.raw`\bworkforce\b`,
  String.raw`\b(?:agent|ai)\s+(?:team|crew|squad)s?\b`,
  String.raw`\bteams?\s+of\s+(?:ai\s+)?agents\b`,
  // "AI agents" counts only beside a creation verb ("create AI agents for sales"), not as a noun in passing.
  String.raw`\b(?:create|build|make|add|set\s+up|spin\s+up|hire)\b(?:\s+\S+){0,3}?\s+(?:ai|autonomous)\s+agents\b`,
  String.raw`\b(?:\d+|two|three|four|five|six|seven|eight|nine|ten|several|multiple|a\s+few|some)\s+(?:ai\s+)?agents\b`,
].join('|'), 'i');

export function isWorkforceRequest(request: unknown): boolean {
  return typeof request === 'string' && WORKFORCE_REQUEST.test(request);
}

export interface WorkforceRouting {
  /** Set when the call is a misroute: the refusal that names the tool that works. */
  readonly redirect?: string;
  /** Set when the redirect stood aside because the tool failed earlier this turn. */
  readonly warning?: string;
}

/**
 * ONE AGENT ON A BOARD WITH AN APP is a manifest agent, not a card (Agent World decision 3): the agent-team
 * tool declares it as a single-agent team, so the board, the room and the chat all read it from the manifest.
 * With no app the card is the agent, as before. Same escape hatch as {@link workforceToolRedirect}: when the
 * team tool already failed this turn, the card goes through with a warning.
 */
export function appAgentRedirect(kind: CreationObjectKind, hasApp: boolean, earlierFailure?: string): WorkforceRouting {
  if (kind !== 'agent' || !hasApp) return {};
  if (earlierFailure !== undefined) {
    return { warning: `${CANVAS_AGENT_TEAM_TOOL} already failed this turn (${earlierFailure}), so this agent card was created by hand and is not part of the app.` };
  }
  return { redirect: `This board has an app, so an agent is declared in the app's manifest, not added as a card. Call ${CANVAS_AGENT_TEAM_TOOL} with agent { id, role, brief } (no team) instead.` };
}

export function workforceToolRedirect(kind: CreationObjectKind, fields: unknown, request: unknown, earlierFailure?: string): WorkforceRouting {
  const record = fields && typeof fields === 'object' && !Array.isArray(fields) ? fields as Record<string, unknown> : {};
  const hasRoster = Array.isArray(record.participants) && record.participants.length > 0;
  const misroute = isWorkforceRequest(request) && ((kind === 'team' && !hasRoster) || kind === 'agent');
  if (!misroute) return {};
  if (earlierFailure !== undefined) {
    return { warning: `${CANVAS_AGENT_TEAM_TOOL} already failed this turn (${earlierFailure}), so this ${kind} card was created by hand. It will not run as a workforce: tell the user the workforce could not be built and why.` };
  }
  return { redirect: `An agent team or AI workforce is NOT built from ${kind} cards: they stay "Needs setup" with no instructions and nothing runs. Call ${CANVAS_AGENT_TEAM_TOOL} ONCE (team "growth-workforce" unless the user names another). It works on a board with no app yet: it creates the app and the whole team, with every agent's instruction file, in that single call. Do not add agents or connect them one by one.` };
}
