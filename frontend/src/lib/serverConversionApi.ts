/**
 * Server conversion client (HOST-G015) — the hand-written server a project ships is
 * never hosted; its routes are converted into canvas handlers at publish.
 *
 *   GET  /api/projects/:id/backend/server-conversion         the plan + what is live
 *   POST /api/projects/:id/backend/server-conversion/apply   write the converted handlers
 *   POST /api/projects/:id/backend/server-conversion/agent   ask an agent for the rest
 *
 * The reason codes are the closed vocabulary in `@builderforce/creation-canvas-contract`,
 * the same declaration the API produces them from; the panel translates each one under
 * `ide.publish.server.reason.*`.
 */

import { isServerConversionReason, type RuleApprovalReason } from '@builderforce/creation-canvas-contract';
import { apiRequest } from './apiClient';

/** A reason code the client does not know (a newer server) falls back to the generic line. */
export const serverReasonKey = (reason: string): string =>
  isServerConversionReason(reason) ? `publish.server.reason.${reason}` : 'publish.server.reason.unknown';

export type ConversionOutcome =
  /** Every rule route (round 7) waits for a person's approval before it goes live (`ruleApprovals`). */
  | { status: 'rule'; handlerName: string; document: Record<string, unknown> }
  | { status: 'needsAgent'; reason: string; handlerName: string }
  | { status: 'unsupported'; reason: string };

export interface ConversionRoute {
  method: string;
  path: string;
  file: string;
  line: number;
  bodyHash: string;
  snippet: string;
  outcome: ConversionOutcome;
}

export interface ConversionProposal {
  /** Detected guards. An empty list means public once live. Older APIs omit this. */
  guards?: string[];
  name: string;
  method: string;
  path: string;
  snippet: string;
  document: Record<string, unknown>;
  /** Hash of exactly this document — sent back with the approval. */
  hash: string;
}

export interface ServerConversionView {
  detected: boolean;
  plan: {
    inventory: {
      entry: string;
      framework: 'express' | 'hono' | 'opaque';
      blockers: Array<{ kind: string; file: string; line: number; detail: string }>;
    };
    routes: ConversionRoute[];
    planHash: string;
  } | null;
  /** What `apply` takes: the plan's hash, or `no-server` once the server is gone. */
  planHash: string;
  live: Record<string, { by: 'rule' | 'agent'; stale: boolean }>;
  /**
   * Rule handlers waiting on a person's approval (every converted rule route, round 7), by
   * name → approval hash of the document shown. Includes a LIVE handler apply would rewrite.
   */
  ruleApprovals: Record<string, string>;
  /** Why each `ruleApprovals` entry waits; `changed` / `classifier` mark an update to a live handler. */
  ruleApprovalReasons: Record<string, RuleApprovalReason>;
  /**
   * Per `ruleApprovals` entry, the guards detection found in front of the route; empty means
   * none, so it is public once live. Optional: an older API does not send it.
   */
  ruleApprovalGuards?: Record<string, string[]>;
  proposals: ConversionProposal[];
  rejectedProposals: Array<{ name: string; reason: string }>;
  conflicts: Array<{ method: string; path: string; handler: string }>;
  /** Handlers conversion made whose route — or whole server — is gone. Applying removes them. */
  orphans: string[];
}

/** One approval: the name and the hash of the exact document the person saw. */
export interface ConversionApproval {
  name: string;
  hash: string;
}

export interface ServerConversionApplyResult {
  ok: true;
  written: string[];
  removed: string[];
  flaggedStale: string[];
  unchanged: string[];
  awaitingApproval: string[];
  conflicts: Array<{ name: string; reason: string }>;
  rejected: Array<{ name: string; reason: string }>;
}

export interface ServerConversionAgentRun {
  ok: true;
  taskId: number;
  executionId: number | null;
  /** A reason code (`run-refused`, …) the panel translates; never shown raw. */
  refusal: string | null;
  /** The dispatcher's own sentence (English), for logs only. */
  refusalDetail?: string | null;
}

const base = (projectId: number) => `/api/projects/${projectId}/backend/server-conversion`;

export const serverConversionApi = {
  view: (projectId: number) => apiRequest<ServerConversionView>(base(projectId)),
  apply: (projectId: number, planHash: string, accept: readonly ConversionApproval[] = []) =>
    apiRequest<ServerConversionApplyResult>(`${base(projectId)}/apply`, {
      method: 'POST',
      body: JSON.stringify({ planHash, accept }),
      // 409: the server code (or an approved document) changed since it was shown — the notice reloads.
      expectedErrors: [409],
    }),
  convertWithAgent: (projectId: number) =>
    apiRequest<ServerConversionAgentRun>(`${base(projectId)}/agent`, {
      method: 'POST',
      body: JSON.stringify({}),
      // 409: a conversion run is already working on this project, or (code `repo-backed`) the project is linked to a repository.
      expectedErrors: [409],
    }),
};
