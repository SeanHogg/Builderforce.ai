import { stripComments } from '../../../packages/agent-tools/src/scan/stripComments.mjs';

export const PRIMITIVES = [
  {
    id: 'calendar-grid',
    owner: 'components/calendar/',
    primitive: 'components/calendar/Calendar.tsx',
    why:
      'A day / week / month grid belongs to the ONE calendar. Three of these existed at once —\n' +
      '   the canvas surface, ScheduleCalendar and MeetingsCalendar (which had two) — and each\n' +
      '   had its own lane packing, its own overflow rule and its own drag handling, so a fix to\n' +
      '   any of them reached one third of the product.',
    fix:
      'Render <Calendar> from @/components/calendar/Calendar and hand it CalendarEvents. What is\n' +
      '   genuinely yours — the reading, the colour rule, what a click means, per-slot shading —\n' +
      '   is props. See components/ScheduleCalendar.tsx (90 lines) for the shape.',
    threshold: 2,
    signals: [
      // Seven columns of days, however it is spelled — CSS grid, inline style, or a
      // template literal building one.
      { name: 'seven-column day grid', test: /repeat\(\s*\$?\{?\s*(?:7|COLS)\b/ },
      // The six-week month. 42 cells is the shape every paper calendar settled on and
      // no re-implementation avoids it.
      { name: 'six-week month (42 cells)', test: /\b42\b\s*\}|DAYS_IN_GRID|length:\s*42/ },
      // Week-start arithmetic: back up to the first day of the week off `getDay()`.
      { name: 'week-start arithmetic', test: /setDate\([^)]*getDay\(\)/ },
      // An hour-row grid — the day/week reading.
      { name: 'hour-row grid', test: /HOUR_START|HOUR_END|hourRow|hourCell|SLOT_MIN/ },
      // Lane packing: the "which row does this bar sit on" loop a month grid needs
      // once entries can span days.
      { name: 'span lane packing', test: /MAX_LANES|laneCount|\blanes\[/ },
      // The "+N more" overflow every month cell grows the moment it has a cap.
      { name: 'day-cell overflow count', test: /moreItems|\+\{?\s*(?:hidden|overflow)/ },
      // Monday-first normalisation. The canvas month grid spelled its week start this
      // way rather than through `setDate(getDay())`, and scored 1/2 on the first draft
      // of this list — which is the whole reason the signals below exist. A signal set
      // is only worth what it catches, so it was measured against all three
      // implementations before landing (see the `--stdin` note in the header).
      { name: 'Monday-first weekday index', test: /getDay\(\)[^;\n)]*%\s*7|%\s*7[^;\n]*getDay\(\)/ },
      // A day cell that belongs to the month either side, dimmed. Only a month grid has
      // days it is drawing and not about.
      { name: 'outside-month day cells', test: /\binMonth\b|data-outside|outsideMonth/ },
      // The weekday header row a seven-column grid grows the moment it means days.
      { name: 'weekday header row', test: /weekday:\s*['"](?:short|narrow)['"]/ },
    ],
  },
  {
    id: 'tenant-override-card',
    owner: 'components/admin/TenantOverrideCard.tsx',
    primitive: 'components/admin/TenantOverrideCard.tsx',
    why:
      'The per-tenant superadmin overrides are the same card with different controls. The premium\n' +
      "   flag copied the token cap — its own comment said \"Mirrors TenantTokenLimitOverrideEditor\" —\n" +
      '   and carried its own saving/error state, its own card chrome and its own stopPropagation on\n' +
      '   a Save button that sits inside a clickable tenant row. A third override would have copied\n' +
      '   whichever of the two its author happened to open.',
    fix:
      'Render <TenantOverrideCard> from @/components/admin/TenantOverrideCard and pass your own\n' +
      '   controls as `children(saving)`. It owns the frame, the save, `saving` and the error; you\n' +
      '   own the mode controls and what dirty means. See TenantPremiumOverrideEditor.tsx (two\n' +
      '   radios) and TenantIntegerOverrideEditor.tsx (three radios + a number input).',
    // Its callers keep the domain vocabulary the signals below look for — an
    // override editor still fires its own PATCH and still names its own i18n
    // keys, because that is the part it OWNS. A file that imports the card is
    // using it, so importing is the exemption; only a hand-rolled one scores.
    exemptImporters: true,
    threshold: 2,
    signals: [
      // The per-tenant PATCH an override editor fires itself.
      { name: 'per-tenant override PATCH', test: /adminApi\.setTenant\w*Override/ },
      // The i18n namespace the overrides live in.
      { name: 'tenant override i18n keys', test: /['"]tenants\.\w*[Oo]verride\./ },
      // A radio group named per tenant — what you write when the card is repeated
      // down a list of tenants and the groups must not collide.
      { name: 'per-tenant radio group', test: /name=\{`[^`]*\$\{tenantId\}`\}/ },
      // Save inside a clickable tenant row. Nothing else in this card needs it.
      { name: 'stopPropagation on save', test: /stopPropagation\(\)[\s\S]{0,120}void\s+save\(\)/ },
    ],
  },
  {
    id: 'format-bytes',
    // No owner: the primitive lives in packages/format-bytes, outside frontend/src, so nothing this script
    // walks is the primitive and no file in frontend/src may define its own byte formatter.
    owner: null,
    primitive: '@builderforce/format-bytes formatBytes (packages/format-bytes/src/index.ts)',
    why:
      'A byte count rendered as "1.2 MB" is one function with one rule. Six copies existed — canvasDocuments,\n' +
      '   CreationNode, SitePublishPanel, SiteReleasePanel, jobVocabulary and an inline one in\n' +
      '   AgentHostWorkspaceContent — and they disagreed on decimals, on where KB became MB, and\n' +
      '   on what an empty file says.',
    fix:
      'import { formatBytes } from \'@builderforce/format-bytes\' and call it. Guard the empty case at the\n' +
      '   call site (`size > 0 ? formatBytes(size) : \'\'`) if your label wants to say nothing.',
    threshold: 2,
    signals: [
      // The unit ladder every re-implementation writes out.
      { name: 'byte unit ladder', test: /\[\s*['"]B['"]\s*,\s*['"]KB['"]/ },
      // Stepping down by 1024 (a loop, a log, or a chain of divisions).
      { name: 'divide by 1024', test: /\/=?\s*1024\b|Math\.log\(1024\)|1024\s*\*\*/ },
      // The "is it still bytes" comparison a hand-rolled formatter branches on.
      { name: 'kilobyte branch', test: /\b(?:bytes|size|value|n)\s*[<>]=?\s*1024\b/ },
    ],
  },
  {
    id: 'panel-close-button',
    owner: 'components/PanelCloseButton.tsx',
    primitive: 'components/PanelCloseButton.tsx',
    why:
      'Every slide-out panel needs one way out, and seven surfaces each drew their own: the same\n' +
      '   36px bordered box and the same two-line X, at four sizes, with four different aria\n' +
      '   labels — and two of them put it on the LEFT of the header while the rest put it on the\n' +
      '   right. Where the way out of a panel lives is not a per-panel decision.',
    fix:
      'Render <PanelCloseButton onClose={...} /> from @/components/PanelCloseButton, LAST in the\n' +
      "   header's trailing group so it lands in the top-right corner. Pass `label` only when the\n" +
      '   panel genuinely names what is being closed.',
    // Both signals, because an X on its own is innocent: a hamburger toggles to
    // one, a cart row removes with one, a toast dismisses with one. What says
    // "panel close" is the two together — the inline-styled icon box AND a
    // dismiss handler, on the same button.
    threshold: 2,
    signals: [
      // The 36px bordered icon box, re-declared inline, wrapping the X.
      {
        name: 'inline icon-button box around the X',
        test: /width:\s*3[26],[\s\S]{0,400}?border:\s*'1px solid var\(--border-subtle\)'[\s\S]{0,800}?x1=["']18["']\s+y1=["']6["']/,
      },
      // A dismiss handler on the button that draws the X.
      {
        name: 'dismiss handler on the X button',
        test: /onClick=\{[^}]{0,80}[Cc]lose[^}]{0,80}\}[\s\S]{0,800}?x1=["']18["']\s+y1=["']6["']/,
      },
    ],
  },
  {
    id: 'slugify',
    owner: '../packages/creation-canvas-contract/',
    primitive: '@builderforce/creation-canvas-contract slugify (packages/creation-canvas-contract/src/slug.ts)',
    why:
      'Lower-case, fold to [a-z0-9], collapse to dashes, trim the edges: fourteen copies across\n' +
      '   the api, the frontend and the contract package, each with its own max length, its own\n' +
      '   fallback and its own view on diacritics — so the same title produced different slugs on\n' +
      '   different surfaces.',
    fix:
      'import { slugify } from \'@builderforce/creation-canvas-contract\' and pass what is yours as\n' +
      '   options: { maxLength, fallback, separator, foldDiacritics, unicode }.',
    threshold: 2,
    signals: [
      // Everything that is not [a-z0-9] becomes the separator.
      { name: 'non-alphanumerics to separator', test: /replace\(\/\[\^a-z0-9\]\+?\/[gi]*,\s*['"][-_]['"]\)/ },
      // Leading/trailing separators stripped.
      { name: 'edge separators trimmed', test: /replace\(\/(?:\(\^-\+\|-\+\$\)|\^-\+\|-\+\$|\^-\|-\$|\^_\+\|_\+\$)\/g?,\s*['"]['"]\)/ },
      // Lower-cased immediately before the character fold.
      { name: 'lowercase before slugging', test: /toLowerCase\(\)\s*\.\s*(?:trim\(\)\s*\.\s*)?(?:normalize\(['"]NFKD['"]\)\s*\.\s*)?replace\(\/\[\^[^\/]*\/[gi]*,\s*['"][-_]['"]\)/ },
    ],
  },
];

/** The module name a caller would import the primitive by, e.g. `TenantOverrideCard`. */
function primitiveModule(primitive) {
  return primitive.primitive.replace(/^.*\//, '').replace(/\.[jt]sx?$/, '');
}

/** Repo-relative, forward-slashed — the baseline key. */

/**
 * Which of a primitive's signals a file carries.
 *
 * Comments are stripped first, so a file that DOCUMENTS the primitive — this
 * script, an adapter explaining what it no longer draws, a DONE.md-style header
 * — is scored on its code rather than on its prose. Getting that wrong would
 * punish exactly the files that did the right thing.
 */
export function signalsIn(text, primitive, consumers) {
  const code = stripComments(text);
  // Opt-in per primitive, because it is a real loosening: a file could import the
  // primitive AND still draw its own copy beside it. It is right only where the
  // signals are DOMAIN vocabulary that a legitimate caller keeps — an override
  // editor still owns its own PATCH and its own i18n keys — rather than the
  // primitive's own shape, which a caller has no reason to restate.
  if (primitive.exemptImporters && consumers && importsAny(code, consumers)) return [];
  return primitive.signals.filter((signal) => signal.test.test(code)).map((signal) => signal.name);
}

/** Does this code import a module with one of these basenames? */
function importsAny(code, moduleNames) {
  for (const name of moduleNames) {
    if (new RegExp(`from\\s+['"][^'"]*/${name}['"]`).test(code)) return true;
  }
  return false;
}

/**
 * Every module that reaches the primitive, transitively.
 *
 * One level is not enough. `TenantTokenLimitOverrideEditor` is a thin config over
 * `TenantIntegerOverrideEditor`, which is what actually renders the card — it is
 * two hops from the primitive and as far from a re-implementation as a file can
 * be, and a one-hop rule reported it as the duplicate.
 *
 * @param {object} primitive
 * @param {Map<string, string>} texts Repo-relative path → file text.
 * @returns {Set<string>} Module basenames, the primitive's own included.
 */
function consumersOf(primitive, texts) {
  const names = new Set([primitiveModule(primitive)]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [relPath, text] of texts) {
      const base = relPath.replace(/^.*\//, '').replace(/\.[jt]sx?$/, '');
      if (names.has(base)) continue;
      if (!importsAny(text, names)) continue;
      names.add(base);
      grew = true;
    }
  }
  return names;
}


const accepts = path => path.startsWith('frontend/src/') && /\.(tsx?|css)$/.test(path) && !/\.(test|spec)\.tsx?$/.test(path);
function duplicates(snapshot) {
  const texts = new Map();
  for (const [file, text] of snapshot) if (accepts(file)) texts.set(file.slice('frontend/src/'.length), text);
  const current = new Map();
  const consumers = new Map(
    PRIMITIVES.filter((primitive) => primitive.exemptImporters).map((primitive) => [
      primitive.id,
      consumersOf(primitive, texts),
    ]),
  );

  for (const [relPath, text] of texts) {
    for (const primitive of PRIMITIVES) {
      // `owner: null` is a primitive outside frontend/src: no file here is exempt.
      if (primitive.owner && relPath.startsWith(primitive.owner)) continue;
      const hits = signalsIn(text, primitive, consumers.get(primitive.id));
      if (hits.length < primitive.threshold) continue;
      current.set(`${primitive.id} :: ${relPath}`, { primitive, relPath, hits });
    }
  }
  return [...current].map(([key, { relPath, primitive, hits }]) => ({
    key, file: 'frontend/src/' + relPath, line: 1, message: 'Reuse ' + primitive.id + ' (' + hits.join(', ') + ').',
  }));
}

export const primitiveRule = {
  id: 'check:primitives', scope: 'repo', whole: true, targets: ['frontend/src'], accepts, run: duplicates,
  ratchet: {
    name: 'check-primitive-duplication', baseline: 'frontend/scripts/.primitive-baseline.txt', decisions: {}, strict: true,
    unit: 'duplicate(s)', header: 'Duplicated UI primitives', fixHint: 'Reuse the shared primitive.',
  },
};
