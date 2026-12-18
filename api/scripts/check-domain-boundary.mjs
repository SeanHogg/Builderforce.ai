#!/usr/bin/env node
/**
 * Domain-boundary guard (PRD 20 §3) — one table, one domain.
 *
 * The target model is a 25-table kernel plus 362 tables across 15 domains, each
 * owned by exactly one seat on the roster: the CFO owns finance, the Recruiter
 * owns hiring, the Manager owns delivery. That ownership is only real if a domain
 * can be reviewed on its own, which means cross-domain reads go through the kernel
 * or a named view — never a direct import of another domain's tables.
 *
 * The 16 schema modules under `database/schema/` ARE that map now. They imported
 * each other 82 times when this guard landed, including cycles (`brain` ↔
 * `collaboration`, `work` ↔ `runtime`, `identity` ↔ `billing`). Step 2 merged the
 * modules onto the domains and every one of those cycles went with it: an import
 * between two files that became one file is not a boundary being crossed, it is a
 * boundary that stopped existing. **82 → 38.**
 *
 * WHY EDGES AND NOT A BAN. The two categories that are not violations are exempt
 * by rule rather than by baseline — a read of the kernel, and a foreign key to
 * `tenants`, which is tenancy. What is left is the real number. So the unit is
 * the EDGE
 * (`from.ts -> to.ts`), baselined, shrinking as PRD 20 §5 step 2 merges modules
 * into domains. A new edge between two modules that did not previously touch is
 * the thing worth failing on, because that is a boundary being crossed for the
 * first time and it is cheapest to argue about then.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isNonTestTs } from '../../scripts/lib/collectSourceFiles.mjs';
import { reportRatchet } from '../../scripts/lib/ratchet.mjs';

const here = resolve(fileURLToPath(import.meta.url), '..');
const schemaDir = resolve(here, '..', 'src', 'infrastructure', 'database', 'schema');

const files = readdirSync(schemaDir).filter(isNonTestTs);
if (files.length === 0) {
  console.error(`❌  No schema modules found under ${schemaDir}. Failing rather than passing vacuously.`);
  process.exit(1);
}

/** `import … from './identity'` / `'./identity.js'` — sibling modules only. A
 *  deeper path is not a domain edge, it is a layering question `check-layering.mjs`
 *  already owns. */
const SIBLING_IMPORT = /^\s*import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+'\.\/([a-zA-Z0-9_]+)(?:\.js)?'/gm;

/**
 * Platform anchors — the references every domain legitimately makes.
 *
 * This guard's original note said it plainly for the first two: "a foreign key to
 * `tenants` is not a boundary violation, it is tenancy" — and that the edge would
 * stay counted only until the kernel existed to route it through. The kernel
 * exists now, and it deliberately does NOT own tenancy: `tenants` and `segments`
 * carry the plan, the billing relationship and the segment tree, which is
 * Identity's bounded context and not a primitive fifteen domains share.
 *
 * `users` joined them for the SAME reason, checked rather than assumed. Every
 * reference to it from the domains that were counted for it is an ACTOR pointer —
 * `created_by`, `author_id`, `owner_user_id`, `assigned_by`, `registered_by`,
 * `actor_id`, `converted_user_id`, `evaluated_by_user_id`. Not one reads Identity's
 * business data: the plan is on `tenants`, and the profile, MFA and session state
 * are on tables no other domain imports. "Which principal did this" is as
 * cross-cutting as "which workspace is this in", and the kernel does not own the
 * answer to either.
 *
 * `tenantApiKeys` is the same pointer with a MACHINE principal on the end of it.
 * Both references to it from outside Identity are `created_by_key_id` — "which
 * credential registered this endpoint", the first question asked when a webhook
 * subscription starts leaking events to a vendor whose contract ended. That is
 * provenance, not a read of Identity's key material, and refusing to record it
 * would not remove the coupling, only the audit trail.
 *
 * WHAT THIS DOES NOT EXEMPT. The rule is unchanged: an import that brings in ONLY
 * anchors is a scoping-or-authorship reference; an import that brings in anything
 * else alongside them — `teams`, `poker_sessions`, `tenant_api_keys`, a member
 * profile — is a real read into Identity's tables and is still counted. And this
 * is a guard over SCHEMA imports, so it speaks about foreign keys, not queries: a
 * domain SELECTing `users.is_superadmin` is a layering question, which
 * `check-layering.mjs` and `check-db-access.mjs` own.
 */
const TENANCY_ANCHORS = new Set(['tenants', 'segments', 'users', 'tenantApiKeys']);

/**
 * The kernel is the sanctioned route, so an edge INTO it is not a violation —
 * it is the rule being followed. PRD 20 §3: "cross-domain reads go through the
 * kernel or a named view, never a direct join into another domain's tables."
 * A domain referencing `objects`, `work_items` or `ledger_entries` is doing
 * exactly what the kernel exists for.
 *
 * The exemption is one-directional and that direction matters: `kernel.ts ->
 * anything` IS counted, and is the edge that would matter most, because the
 * moment the kernel depends on a domain the fifteen modules stop being
 * independently reviewable in the one place it is fatal (§6.2, interface
 * segregation). The kernel currently imports nothing, by construction.
 *
 * WHERE AN ACCEPTED EDGE IS ARGUED. `--update` rewrites the baseline file, so a
 * comment placed there does not survive one regeneration. An edge that is
 * deliberately accepted rather than outstanding work is argued in the DOCSTRING
 * of the table that creates it — see `marketingSessions` in `growth.ts` for the
 * `growth -> identity` edge, which names the two alternatives (a polymorphic
 * `objects` pointer, or a bare uuid) and why both are worse than one counted
 * edge. The baseline stays what it is: a count that may only shrink.
 */
const KERNEL_MODULE = 'kernel.ts';

const findings = [];
for (const file of files.sort()) {
  const text = readFileSync(resolve(schemaDir, file), 'utf8');
  const real = new Set();
  for (const m of text.matchAll(SIBLING_IMPORT)) {
    const to = `${m[2]}.ts`;
    if (to === file || to === KERNEL_MODULE) continue;
    const names = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    if (names.length && names.every((n) => TENANCY_ANCHORS.has(n))) continue;
    real.add(m[2]);
  }
  for (const mod of [...real].sort()) {
    findings.push({ key: `${file} -> ${mod}.ts`, detail: `${file} reads ${mod}.ts directly; a cross-domain read belongs in the kernel or a named view.` });
  }
}

await reportRatchet({
  name: 'check-domain-boundary',
  baselinePath: resolve(here, '.domain-boundary-baseline.txt'),
  findings,
  unit: 'cross-module schema import(s)',
  header: 'Direct imports between schema modules (PRD 20 §3). Shrinks as modules merge into domains; a NEW edge is a boundary crossed for the first time.',
  fixHint:
    'Two schema modules that did not previously reference each other now do. Route the\n' +
    '    reference through the kernel or a named view, or say why these are one domain.',
  update: process.argv.includes('--update'),
});
