/**
 * The rules behind `check-tenant-scope.mjs`: which tables are tenant-owned, which Drizzle statements
 * touch them, and what counts as the statement having thought about tenancy.
 *
 * This module owns the QUESTION "is this statement an unscoped tenant query?". It knows nothing about the
 * baseline, the file walk or the exit code — those are the script's — so the rules are unit-testable.
 */

// ---------------------------------------------------------------------------
// Which tables are tenant-owned?
// ---------------------------------------------------------------------------

/** `export const foo = pgTable('foo', {` … up to the matching close. */
export function tenantOwnedTables(schemaText) {
  const owned = new Set();
  const decl = /export const (\w+)\s*=\s*pgTable\(/g;
  let m;
  while ((m = decl.exec(schemaText)) !== null) {
    const varName = m[1];
    // Walk forward from the opening paren, balancing brackets, to find the end
    // of the pgTable(...) call — that span is the table's definition.
    let i = schemaText.indexOf('(', m.index + m[0].length - 1);
    let depth = 0;
    let end = i;
    for (; end < schemaText.length; end++) {
      const ch = schemaText[end];
      if (ch === '(' || ch === '{' || ch === '[') depth++;
      else if (ch === ')' || ch === '}' || ch === ']') {
        depth--;
        if (depth === 0) break;
      }
    }
    const body = schemaText.slice(i, end);
    if (/\btenantId\s*:/.test(body)) owned.add(varName);
  }
  return owned;
}

/**
 * Tables whose `tenantId` column means PUBLISHER / OWNER of a catalogue entry (or is not an owner at all), and
 * whose reads are legitimately cross-tenant. A `select` driven by one of these is not a violation; an
 * `update` / `delete` still is, unless it is tenant-scoped or carries a `// tenant-scope:` pragma.
 *
 * Each was checked against its schema declaration:
 *
 *   marketplacePersonas  — `tenantId` is the publishing tenant; the public catalogue (`visibility = 'public'`),
 *                          slug-uniqueness and install-count reads are global by design. The publisher's own
 *                          management routes still filter by `tenantId`.
 *   marketplaceKnowledge — the same shape for knowledge listings (migration 0252): `tenantId` is the seller,
 *                          the catalogue is browsed by every tenant.
 *   deviceAuthorizations — RFC 8628 device-code rows. `tenantId` is nullable and only filled in when a signed-in
 *                          user approves the code (it is the tenant the minted key is for, not an owner of the
 *                          row); the device polls by `deviceCodeHash` and the approver by `userCode` — both
 *                          credentials, neither knowing a tenant.
 *
 * Deliberately NOT here (a table-wide exemption would also hide the unscoped OWNER-side reads, so the cross-tenant
 * reads use the `// tenant-scope:` pragma instead): `shareLinks` (token reads are global but list/revoke are the
 * owner's), `freelancerConversations` and `freelancerReviews` (`tenantId` is the employer and the employer-side
 * reads must be scoped; only the freelancer-side reads are cross-tenant).
 */
export const GLOBAL_TABLES = new Set(['marketplacePersonas', 'marketplaceKnowledge', 'deviceAuthorizations']);

// ---------------------------------------------------------------------------
// Whole Drizzle statements
// ---------------------------------------------------------------------------

/**
 * Blank out COMMENTS, preserving every character position.
 *
 * The scanner below is a bracket counter, and prose is full of the characters it
 * counts. A comma inside a `//` comment mid-chain terminated the statement BEFORE its
 * `.where()`, so a properly scoped query was reported as unscoped. A `)` in prose
 * does the same thing in the other direction: it can end the statement early and
 * MASK a real violation.
 *
 * Strings are skipped over but NOT blanked: a raw `sql\`… tenant_id = …\`` is a
 * genuine tenant predicate, and blanking it would turn a scoped query into a
 * reported violation. Skipping is still necessary so that a `//` inside a string
 * (`'https://…'`) is not mistaken for the start of a comment.
 *
 * Positions are preserved (comment bodies become spaces, newlines kept) so
 * reported line numbers still point at the real source.
 */
export function blankComments(text) {
  const out = text.split('');
  const blank = (from, to) => {
    for (let i = from; i < to && i < out.length; i++) if (out[i] !== '\n') out[i] = ' ';
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      blank(i, stop);
      i = stop;
    } else if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      blank(i, stop);
      i = stop;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      let j = i + 1;
      for (; j < text.length; j++) {
        if (text[j] === '\\') { j++; continue; }
        if (text[j] === ch) break;
        // An unterminated quote is an apostrophe in prose we mis-read, not a
        // string — stop at the newline rather than skip the rest of the file.
        if (text[j] === '\n' && ch !== '`') break;
      }
      i = j + 1;
    } else {
      i++;
    }
  }
  return out.join('');
}

/**
 * The inverse of {@link blankComments}: keep ONLY the comments, blanking code AND string literals, with every
 * position and newline preserved. A pragma or "DELIBERATELY UNSCOPED" phrase is matched here, so the words inside a
 * string literal (`'// tenant-scope: system-sweep — x'`) never count as a declaration.
 */
export function commentsOnly(text) {
  const code = blankComments(text);
  let out = '';
  for (let i = 0; i < text.length; i++) {
    out += code[i] !== text[i] ? text[i] : text[i] === '\n' ? '\n' : ' ';
  }
  return out;
}

/** A statement head: `db.select(`, `this.db.update(`, `tx.delete(`, … */
const STATEMENT_HEAD = /\b(?:db|tx|trx|this\.db)\s*\.\s*(select|selectDistinct|update|delete)\s*\(/g;

/**
 * From `start` (index of the head), return the full chained statement text.
 * Terminates on `;`, or on a closing bracket that unbalances past the start
 * depth, or on a `,`/newline at depth 0 that cannot continue a chain.
 */
export function extractStatement(text, start) {
  let depth = 0;
  let i = start;
  for (; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') {
      depth--;
      if (depth < 0) break; // ran past the enclosing expression
    } else if (ch === ';' && depth === 0) break;
    else if (ch === ',' && depth === 0) break;
  }
  return text.slice(start, i);
}

/**
 * The DRIVING table(s) of a statement — what it selects from, updates or deletes.
 *
 * Joined tables are deliberately NOT counted: when the driving table is
 * tenant-scoped, a join reached through its foreign key is constrained by that
 * scope already, so flagging the join would be noise rather than signal.
 */
function targetTables(statement) {
  const targets = new Set();
  const re = /\.\s*(?:from|update|delete)\s*\(\s*(\w+)/g;
  let m;
  while ((m = re.exec(statement)) !== null) targets.add(m[1]);
  return targets;
}

/**
 * What counts as "this statement has thought about tenancy".
 *
 * `acrossTenants` is the DECLARED exception: a read with no tenant to filter by —
 * the public marketplace catalogue, a share token, a superadmin surface — which
 * says so in the statement and must still supply an access predicate of its own
 * (see infrastructure/database/tenantScope.ts). It is admitted here rather than
 * through the baseline on purpose: the baseline is frozen DEBT and may only
 * shrink, and filing a deliberate decision there would make the number go up when
 * nothing is owed, then dare the next person to pay it down by breaking a feature.
 *
 * A NAMED SCOPE built on `acrossTenants` counts too. `publicAgentScope` IS an
 * `acrossTenants(ideAgents, 'public_catalogue', …)` call — the one definition of
 * "public" that the listing, the detail read, checkout and the marketplace MCP
 * tools all share. This guard reads one statement at a time and cannot follow the
 * helper, so without naming it here every caller of the shared primitive is
 * reported as an unscoped query — which pushes the next author toward retyping
 * the predicate inline, the exact duplication the primitive exists to prevent.
 */
const SCOPED = /scopedToTenant|scopedToNullableTenant|scopedToSegment|acrossTenants|publicAgentScope|tenantId|tenant_id/;

/** The text inside every `.where( … )` in `statement`, paren-balanced. */
function whereArguments(statement) {
  const out = [];
  const head = /\.\s*where\s*\(/g;
  let m;
  while ((m = head.exec(statement)) !== null) {
    let depth = 1;
    let i = head.lastIndex;
    for (; i < statement.length && depth > 0; i++) {
      const ch = statement[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
    }
    out.push(statement.slice(head.lastIndex, i - 1));
  }
  return out;
}

/**
 * Identifiers the `where` predicate is BUILT FROM but which are declared outside
 * the statement, so the tenant predicate is not in the statement text.
 *
 *   const conds = [eq(t.tenantId, x)];  … .where(and(...conds))     // spread array
 *   const scope = scopedToTenant(t, x); … .where(and(scope, more))  // hoisted SQL
 *
 * Both are admitted on the same terms: the declaration has to carry a tenant
 * predicate of its own (see {@link identCarriesTenant}). Scope is deliberately the
 * `where` arguments and not the whole statement, so a `.set({ … })` payload or a
 * `.from()` alias can never stand in for a predicate.
 */
function predicateIdentifiers(statement) {
  const ids = new Set();
  for (const arg of whereArguments(statement)) {
    const re = /(?:\.\.\.\s*)?\b([A-Za-z_$][\w$]*)\b/g;
    let m;
    while ((m = re.exec(arg)) !== null) ids.add(m[1]);
  }
  // `and(...conds)` can also be assembled outside the `where` and passed in whole.
  const spread = /\.\.\.\s*(\w+)\s*\)/g;
  let m;
  while ((m = spread.exec(statement)) !== null) ids.add(m[1]);
  return ids;
}

/**
 * Does `ident` ever receive a tenant predicate in this file? Matches an initialiser
 * (`const conds = [eq(t.tenantId, …)]`, `const scope = scopedToTenant(t, …)`) and a
 * push (`conds.push(eq(t.tenantId, …))`). The initialiser must MENTION tenancy — an
 * identifier that merely exists proves nothing.
 */
function identCarriesTenant(text, ident) {
  const init = new RegExp(`(?:const|let|var)\\s+${ident}\\b[^;]*(?:${SCOPED.source})`, 's');
  const push = new RegExp(`\\b${ident}\\s*\\.\\s*push\\s*\\([^;]*tenantId`, 's');
  return init.test(text) || push.test(text);
}

// ---------------------------------------------------------------------------
// Declared exceptions: the pragma and the "DELIBERATELY UNSCOPED" comment
// ---------------------------------------------------------------------------

/** The kinds a `// tenant-scope:` pragma may name. */
export const PRAGMA_KINDS = ['credential-keyed', 'parent-verified', 'system-sweep'];

const PRAGMA = /(?:\/\/|\/\*)\s*tenant-scope:\s*([\w-]*)\s*(.*)$/;

/**
 * The pragma attached to a statement: a comment on a line the statement spans, or the line directly above its head.
 *   `// tenant-scope: <credential-keyed|parent-verified|system-sweep> — <reason>`
 * Returns `null` (none), `{ ok: true, kind }`, or `{ ok: false }` when the kind is unknown or the reason is empty —
 * which is itself a violation.
 */
function pragmaFor(lines, commentLines, firstLine, lastLine) {
  for (let n = Math.max(0, firstLine - 1); n <= lastLine && n < lines.length; n++) {
    // The line ABOVE the head counts only as a comment line of its own: a trailing comment on the previous
    // statement (`foo(); // tenant-scope: …`) describes THAT statement, not this one.
    if (n === firstLine - 1 && !lines[n].trim().startsWith('//')) continue;
    // Matched on comment text only, so the words inside a string literal declare nothing.
    // A CRLF file leaves `\r` on every line, and `.` never matches it, so the pragma's `(.*)$` would miss.
    const found = PRAGMA.exec(commentLines[n].replace(/\r$/, ''));
    if (!found) continue;
    const kind = found[1];
    const reason = found[2].replace(/\*\/\s*$/, '').replace(/^[\s—–:-]+/, '').trim();
    return PRAGMA_KINDS.includes(kind) && reason.length > 0 ? { ok: true, kind } : { ok: false };
  }
  return null;
}

/**
 * Is the statement under a "DELIBERATELY UNSCOPED" comment? The comment is either inside / directly above the
 * statement, or the doc comment of the function the statement sits in: the nearest preceding block comment, with
 * only that function's signature (and statements that are not themselves queries) between its end and the statement.
 * Matched on comment text only; a trailing comment of the previous statement does not count.
 */
function underDeliberateComment(text, comments, headIndex, lines, commentLines, firstLine) {
  for (let n = Math.max(0, firstLine - 1); n <= firstLine; n++) {
    if (n === firstLine - 1 && !/^(?:\/\/|\/\*|\*)/.test((lines[n] ?? '').trim())) continue;
    if (/DELIBERATELY UNSCOPED/.test(commentLines[n] ?? '')) return true;
  }
  const close = comments.slice(0, headIndex).lastIndexOf('*/');
  if (close === -1) return false;
  const open = comments.lastIndexOf('/*', close);
  if (open === -1 || !/DELIBERATELY UNSCOPED/.test(comments.slice(open, close))) return false;
  // Another block comment between the doc comment and the statement means it documents something else.
  if (comments.slice(close + 2, headIndex).includes('/*')) return false;
  return onlySignatureBetween(text.slice(close + 2, headIndex));
}

/**
 * `gap` is the code (comments blanked) between a doc comment's `*\/` and a statement head. True when it holds a
 * function / method signature and, inside its body, nothing that ends the function or starts another query:
 * refused when a `}` closes the function (or any `}` precedes a body), when a `;` ends a statement before a body
 * opens, or when another Drizzle statement head sits in the gap.
 */
function onlySignatureBetween(gap) {
  if (new RegExp(STATEMENT_HEAD.source).test(gap)) return false;
  let paren = 0;
  let depth = 0; // brace depth inside the function body; 0 = the body has not opened yet
  for (let i = 0; i < gap.length; i++) {
    const ch = gap[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      for (i++; i < gap.length && gap[i] !== ch; i++) if (gap[i] === '\\') i++;
    } else if (ch === '(') paren++;
    else if (ch === ')') paren--;
    else if (ch === '{') {
      if (depth === 0 && paren > 0) continue; // a destructured parameter, not the body
      depth++;
    } else if (ch === '}') {
      if (depth === 0 && paren > 0) continue;
      if (depth <= 1) return false; // closes the function (or closes nothing it opened)
      depth--;
    } else if (ch === ';' && depth === 0) return false;
  }
  return true;
}

/**
 * Every unscoped statement in `source`, as `{ line, tables }`; an invalid pragma is reported as a violation of its
 * own, `{ line, tables, badPragma: true }`.
 *
 * @param {string} source
 * @param {Set<string>} tenantTables From {@link tenantOwnedTables}.
 */
export function violationsIn(source, tenantTables) {
  // Blanking comments cannot introduce an identifier or a method name.
  if (!/(?:db|tx|trx)/.test(source) || !/(?:select|update|delete)/.test(source)) return [];
  const text = blankComments(source);
  const comments = commentsOnly(source);
  const lines = source.split('\n');
  const commentLines = comments.split('\n');
  const found = [];
  STATEMENT_HEAD.lastIndex = 0;
  let m;
  while ((m = STATEMENT_HEAD.exec(text)) !== null) {
    const statement = extractStatement(text, m.index);
    const firstLine = text.slice(0, m.index).split('\n').length - 1;
    const lastLine = firstLine + statement.split('\n').length - 1;

    const pragma = pragmaFor(lines, commentLines, firstLine, lastLine);
    if (pragma && !pragma.ok) {
      found.push({ line: firstLine + 1, tables: [...targetTables(statement)], badPragma: true });
      continue;
    }

    // GLOBAL_TABLES exempts READS only: the catalogue is browsed across tenants, but an
    // update/delete of one of these rows is the owner's (or a credential's) and needs a
    // tenant predicate or a `// tenant-scope:` pragma like any other write.
    const isRead = m[1] === 'select' || m[1] === 'selectDistinct';
    const targets = [...targetTables(statement)].filter((t) => tenantTables.has(t) && !(isRead && GLOBAL_TABLES.has(t)));
    if (targets.length === 0) continue;
    if (SCOPED.test(statement)) continue;
    if (pragma?.ok) continue;
    // The predicate may be hoisted just above the query — an array that gets
    // spread in, or a single `SQL` const shared by several statements.
    const hoisted = [...predicateIdentifiers(statement)];
    if (hoisted.some((id) => identCarriesTenant(text, id))) continue;
    if (underDeliberateComment(text, comments, m.index, lines, commentLines, firstLine)) continue;
    found.push({ line: firstLine + 1, tables: targets });
  }
  return found;
}
