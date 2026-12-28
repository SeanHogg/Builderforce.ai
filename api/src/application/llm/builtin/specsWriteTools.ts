import { specsWriteTools as definitions } from '@builderforce/agent-tools/builtin/definitions';
/**
 * specsWrite built-in tools — the `specsWrite` slice of the platform CATALOG, extracted verbatim from
 * `builtinMcpService.ts` (order preserved; the composer spreads it in place).
 */

import { specs } from '../../../infrastructure/database/schema';
import { obj, S, str } from '../builtinToolSchema';
import { type BuiltinTool } from '../builtinToolContext';
import { patchStr, touchedPatch } from '../builtinToolPatch';
import { updateSegmentRow } from '../builtinSegmentScope';
import { segmentTool } from './toolFactories';
import { SPEC_STATUSES } from './shared';

export const SPECS_WRITE_TOOLS: BuiltinTool[] = [
  // ---- Specs / PRDs (write) ----
  // specs is segment-scoped (tenant_id + segment_id). specs.get/list/create/delete already exist above.
  segmentTool({
    ...definitions['specs.patch'],
    // The status values are DECLARED, not described. Left as a bare string this took
    // whatever the model guessed, handed it to Postgres, and surfaced the rejection as a
    // 502: `invalid input value for enum spec_status: "shipped"` (VS Code chat #115,
    // 2026-09-20). "shipped" is a perfectly good ROADMAP status and the model had no way
    // to know a spec does not have one — the schema never said. `approvals.decide`
    // directly below has always enumerated its three, and has never failed this way.
    // Taken from `specStatusEnum` itself rather than retyped, so the schema the model is
    // shown, the guard in `run` and the column can never disagree: a migration that
    // changes the enum changes all three at once.
    description: `Update a spec / PRD (goal/status/prd). status is one of ${SPEC_STATUSES.join(' | ')} — a spec has no "shipped" or "done" state; a spec whose work has landed is \`complete\`.`,
    parameters: obj(
      { id: S, goal: S, status: { type: 'string', enum: [...SPEC_STATUSES] }, prd: S },
      ['id'],
    ),
    run: async (ctx, a, seg) => {
      const patch = touchedPatch(a, { goal: patchStr, prd: patchStr });
      if (a.status != null) {
        // Rejected HERE rather than by the column, so the model is told what it may say.
        // Postgres answers an out-of-range enum with `invalid input value for enum
        // spec_status: "shipped"` wrapped in a 502 — a message that names the bad value
        // and not one of the good ones, so a model reading it can only guess again.
        const status = str(a.status).trim().toLowerCase();
        if (!SPEC_STATUSES.includes(status as (typeof SPEC_STATUSES)[number])) {
          throw new Error(
            `status must be one of ${SPEC_STATUSES.join(' | ')} — got "${str(a.status)}". `
            + 'A spec has no "shipped" or "done" state; use `complete` for a spec whose work has landed.',
          );
        }
        patch.status = status;
      }
      return updateSegmentRow(ctx, specs, seg, str(a.id), patch, 'spec');
    },
  }),
];
