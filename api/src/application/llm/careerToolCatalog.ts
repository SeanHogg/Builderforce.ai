/**
 * The CAREER tool catalog — the `recruiter.*`, `hr.*`, `listing.*`, `jobs.*` and
 * `proposals.*` rows, spread into `builtinMcpService`'s `CATALOG`.
 *
 * ── THE GAP THIS CLOSES ──────────────────────────────────────────────────────────
 * PRD 18 §1.2 declared this catalog — twelve `recruiter.*` and thirteen `hr.*` tools,
 * described as "thin adapters over a ported service, not new logic". Measured
 * 2026-08-13, `CATALOG` held ~95 namespaces and ZERO rows in either, while the two
 * built-in agents those tools exist for (`recruiter`, `hr`, provisioned in
 * `provisionBuiltinAgents.ts`) shipped with bios, skill labels and no tools at all. An
 * agent told it "owns hiring end to end" and handed no hiring tool does not report the
 * absence — it improvises a limitation, the failure mode documented at length for
 * `canvas_add_image` in `packages/creation-canvas-contract/src/canvasTools.ts`.
 *
 * ── WHY THE SEEKER HALF IS HERE TOO ──────────────────────────────────────────────
 * The marketplace rows that already existed (`jobs.create`, `jobs.list_mine`,
 * `jobs.proposals`, `proposals.shortlist|evaluate|decline`) are ALL the hiring side of
 * the transaction. `jobRoutes.ts` has served public browse, apply-by-proposal,
 * `proposals/mine` and withdraw the whole time, with no tool in front of them — so an
 * agent on this platform could post a job and decline you, and could not find you a job
 * or apply on your behalf. `jobs.search`, `jobs.get`, `proposals.submit`,
 * `proposals.mine` and `proposals.withdraw` are the missing half, and they replay
 * the existing routes rather than reaching past them into the tables.
 *
 * ── ONE LISTING, TWO KINDS OF DEMAND ─────────────────────────────────────────────
 * `listing.*` operates on the SAME `freelancer_profiles` row the "list my services"
 * flow already owns, now carrying career intent (migration 0462). There is no candidate
 * profile and no application table: `job_postings.postingType` already accepts `'fte'`
 * and `job_proposals` already runs submitted → shortlisted → accepted → declined →
 * withdrawn, so a job application IS a proposal on an FTE posting. See
 * `application/career/listing.ts` for the argument in full.
 *
 * ── TOOLS MEASURE; THE MODEL WRITES ──────────────────────────────────────────────
 * Every analytical row here returns counts, anchored evidence and an `instruction`, and
 * none of them generate prose. That is deliberate: on this platform the CALLER of an
 * MCP tool is itself a language model, so a tool that writes the paragraph is doing the
 * caller's job worse than the caller would, with none of the conversation context. It
 * also makes every number reproducible — a résumé score that comes out of a model moves
 * when you ask twice, and people rewrite their documents to chase it.
 *
 * ── LAYOUT ───────────────────────────────────────────────────────────────────────
 * The rows live in `./careerToolCatalog/` by responsibility: `resumeTools` and
 * `careerPlanningTools` (pure — guest-safe), `marketplaceTools` (tenant routes),
 * `hrmsTools` (connector port), `reviewTools` (model-assisted); `helpers` holds the
 * shared argument guards. This file composes them and owns the guest boundary.
 */

import type { SeekingMode } from '../career';
import type { BuiltinTool } from './builtinToolContext';
import { RESUME_TOOLS } from './careerToolCatalog/resumeTools';
import { PLANNING_TOOLS } from './careerToolCatalog/careerPlanningTools';
import { MARKETPLACE_TOOLS } from './careerToolCatalog/marketplaceTools';
import { HRMS_TOOLS } from './careerToolCatalog/hrmsTools';
import { REVIEW_TOOLS } from './careerToolCatalog/reviewTools';

/**
 * Every tool in the two groups below runs entirely on text the caller supplies, which is
 * why the same implementations serve an anonymous visitor through the guest surface.
 * Their ids are re-exported as {@link GUEST_SAFE_CAREER_TOOLS} so the guest boundary is
 * derived from this list rather than maintained as a second hand-written copy that can
 * drift.
 */
const PURE_TOOLS: BuiltinTool[] = [...RESUME_TOOLS, ...PLANNING_TOOLS];

/** The tenant rows — they replay the routes (or the connector port) that already own this data. */
const TENANT_TOOLS: BuiltinTool[] = [...MARKETPLACE_TOOLS, ...HRMS_TOOLS, ...REVIEW_TOOLS];

/** Every career row, spread into the builtin `CATALOG`. */
export const CAREER_TOOLS: BuiltinTool[] = [...PURE_TOOLS, ...TENANT_TOOLS];

/**
 * The career tools an ANONYMOUS visitor may run.
 *
 * Derived from `PURE_TOOLS` rather than hand-listed, because the property that makes a
 * tool guest-safe here is exactly the property that put it in that array: it runs on
 * text the caller supplies, reaches no tenant resource, no network and no clock. A tool
 * added to the tenant half can therefore never leak into the guest vocabulary by
 * someone forgetting to update a second list — the drift that
 * `packages/creation-canvas-contract/src/canvasTools.ts` exists to document.
 */
export const GUEST_SAFE_CAREER_TOOLS: readonly string[] = PURE_TOOLS.map((t) => t.tool);

/** Look up one guest-safe career tool's implementation by its dotted id. */
export function guestCareerTool(tool: string): BuiltinTool | undefined {
  return PURE_TOOLS.find((t) => t.tool === tool);
}

/** The seeking modes the listing tools accept — re-exported for the route layer. */
export type { SeekingMode };
