import { sourceRule } from '../../../packages/agent-tools/src/scan/sourceRule.mjs';

const directory = 'api/src/infrastructure/database/schema/';
const manifestFile = 'api/src/application/kernel/DomainService.ts';
const isModule = path => path.startsWith(directory) && /^[^/]+\.ts$/.test(path.slice(directory.length)) && !path.endsWith('.test.ts');
const hasModules = texts => [...texts.keys()].some(isModule);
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


const boundary = sourceRule('check:domain-boundary', [directory.slice(0, -1)], isModule, (path, text, report) => {
  const file = path.slice(directory.length);
  const real = new Map();
  for (const m of text.matchAll(SIBLING_IMPORT)) {
    const to = `${m[2]}.ts`;
    if (to === file || to === KERNEL_MODULE) continue;
    const names = m[1].split(',').map((s) => s.trim()).filter(Boolean);
    if (names.length && names.every((n) => TENANCY_ANCHORS.has(n))) continue;
    if (!real.has(m[2])) real.set(m[2], text.slice(0, m.index).split('\n').length);
  }
  for (const mod of [...real.keys()].sort()) {
    report(real.get(mod), 'Route the cross-domain read through the kernel or a named view.', file + ' -> ' + mod + '.ts');
  }
});

const ROOT_TABLE = {
  // Backed by a table in the domain's own module.
  agents:       'agents',
  canvas:       'creation_sessions',
  governance:   'soc_controls',
  hiring:       'job_postings',
  investor:     'companies',
  legal:        'legal_entities',
  operations:   'work_orders',
  revenue:      'deals',
  support:      'support_tickets',
  /** Four campaign tables live in `growth.ts` (marketing / social / email / ad) and
   *  the manifest's `campaign` is the marketing one the surface leads with. Named
   *  explicitly rather than matched by prefix: "which of the four" is a question a
   *  guard must not answer by guessing. */
  growth:       'marketing_campaigns',
  /** The employment RECORD, not the person — `users` is identity's. */
  people:       'people_employees',

  // Backed by a kernel primitive — the sanctioned shared home.
  delivery:     'work_items',
  finance:      'ledger_entries',
  integrations: 'connections',

  // `objects` rows: no DDL of their own, by design.
  /** A party is an `objects` row; `party_roles` (kernel) is what it PLAYS, which is a
   *  different fact and deliberately not the root. */
  identity:     null,
  /** `signal` is the observability EVENT, carried as `activity_log` / `metric_facts`
   *  rows. Note that `monitors` (delivery) and `uptime_monitors` (platform) are two
   *  genuinely different concepts that share a word — neither is the root. */
  platform:     null,
  /** A listing sells as a `catalog_items` row (kernel); `listings` is not a table and
   *  must not become one. */
  commerce:     null,
};

// ── Where every table is declared ───────────────────────────────────────────

function rootTables(texts) {
  const files = [...texts.keys()].filter(isModule).map(file => file.slice(directory.length));
  const declaredIn = new Map(); // table name -> module file
  for (const file of files) {
    for (const m of texts.get(directory + file).matchAll(/pgTable\(\s*'([a-z0-9_]+)'/g)) {
      declaredIn.set(m[1], file);
    }
  }

  // ── The roster, read from the manifest rather than restated ─────────────────
  const manifest = texts.get(manifestFile);
  const roster = [...manifest.matchAll(/domain:\s*'(\w+)',[\s\S]{0,400}?rootKind:\s*'(\w+)'/g)]
    .map(([, domain, rootKind]) => ({ domain, rootKind }));
  if (!roster.length) return [{ file: manifestFile, line: 1, message: 'No domains in DOMAIN_MANIFEST.' }];

  /** `job_posting` → `job_postings`. Only used to police the `null` entries. */
  const plural = (s) => (s.endsWith('y') ? `${s.slice(0, -1)}ies` : s.endsWith('s') ? `${s}es` : `${s}s`);

  const problems = [];
  for (const { domain, rootKind } of roster) {
    const own = `${domain}.ts`;

    if (!(domain in ROOT_TABLE)) {
      problems.push(
        `${domain} (rootKind '${rootKind}') has no entry in ROOT_TABLE.\n` +
          `        A new seat declares where its root entity lives. Add a line to\n` +
          `        scripts/lib/domainRules.mjs — the table name, or null if the root\n` +
          `        is an \`objects\` row.`,
      );
      continue;
    }

    const table = ROOT_TABLE[domain];

    if (table === null) {
      const guess = plural(rootKind);
      const found = declaredIn.get(guess);
      if (found) {
        problems.push(
          `${domain}'s rootKind '${rootKind}' is recorded as an \`objects\` row, but \`${guess}\` is now a\n` +
            `        table declared in ${found}.\n` +
            `        Either it belongs in ${own} and ROOT_TABLE should name it, or it is a\n` +
            `        different concept that happens to share the word — say which, here.`,
        );
      }
      continue;
    }

    const found = declaredIn.get(table);
    if (!found) {
      problems.push(
        `${domain}'s root table \`${table}\` is not declared in any schema module.\n` +
          `        Either it was renamed (update ROOT_TABLE) or it was deleted (the seat has no root).`,
      );
      continue;
    }
    if (found !== own && found !== KERNEL_MODULE) {
      problems.push(
        `${domain} declares rootKind '${rootKind}', but \`${table}\` is declared in ${found}, not ${own}.\n` +
          `        A seat whose own root entity lives in another seat's module cannot be reviewed on\n` +
          `        its own, and its children cannot declare a foreign key to it without crossing a\n` +
          `        domain boundary — which is how \`job_applications.job_posting_id\` came to be a bare\n` +
          `        column. Move the table (and the family that hangs off it) into ${own}; carry any\n` +
          `        cross-domain columns as plain ids, per §3.`,
      );
    }
  }
  return problems.map(message => ({ file: manifestFile, line: 1, message }));
}

export const domainRules = [
  { ...boundary, ready: hasModules, ratchet: {
    name: 'check-domain-boundary', baseline: 'api/scripts/.domain-boundary-baseline.txt', decisions: {},
  unit: 'cross-module schema import(s)',
    header: 'Direct imports between schema modules (PRD 20 §3). Shrinks as modules merge into domains; a NEW edge is a boundary crossed for the first time.',
    fixHint:
      'Two schema modules that did not previously reference each other now do. Route the\n' +
      '    reference through the kernel or a named view, or say why these are one domain.',
  } },
  {
    id: 'check:domain-root-table', scope: 'repo', targets: [...boundary.targets, manifestFile], whole: true,
    accepts: path => path === manifestFile || isModule(path),
    ready: texts => hasModules(texts) && texts.has(manifestFile), run: rootTables,
  },
];
