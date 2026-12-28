const prefix = 'frontend/src/';
const REGISTRY = prefix + 'lib/navGroups.ts';
const PUBLIC_REGISTRY = prefix + 'lib/publicDestinations.ts';
const EN = prefix + 'i18n/messages/en.json';
const required = [REGISTRY, PUBLIC_REGISTRY, EN, prefix + 'app/globals.css', prefix + 'lib/seats.ts'];
const source = file => file.startsWith(prefix) && /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.includes('/__tests__/');

const ALLOWED = new Map([
  ['src/lib/navGroups.ts', 'THE registry, app half — where a signed-in person can go.'],
  ['src/lib/publicDestinations.ts', 'THE registry, public half — which pages a signed-out visitor can reach.'],
  // `src/lib/content.ts` used to sit here, exempted as "marketing CONTENT, not
  // app destinations". The exemption was FALSE, and the ratchet stayed green
  // while `FOOTER_COLUMNS` and `RESOURCE_NAV_LINKS` — the site footer and the
  // Learn ▾ menu — declared destinations behind it. That is how the storefront
  // came to be called "Workforce Registry" in the footer and "Marketplace"
  // everywhere else, and how an `/agents` link outlived the `/agents`
  // destination. Both lists are registry rows now, and the exemption is gone:
  // an allow-list entry is only as good as the sentence justifying it, so this
  // one is left in place as a comment rather than deleted silently.
  ['src/lib/adminGroups.ts', 'Level-2 sub-views of the Platform Admin destination, which the registry references by import rather than restating.'],
  ['src/lib/destinations/registry.ts', 'A DERIVED projection for the ⌘K palette — it flattens the registry, and declares nothing of its own beyond two canvas rows.'],
]);

function destinations(texts) {
  const failures = [];
  const fail = message => failures.push({ file: REGISTRY, line: 1, message });
  const railSource = texts.get(REGISTRY);
  const publicSource = texts.get(PUBLIC_REGISTRY);
  /** Both halves, for the checks that span them (a rail row pointing at an
   *  explainer; a public page bound to a rail row that does not exist). */
  const registrySource = `${railSource}
  ${publicSource}`;

  // ── 1 · One declaration ────────────────────────────────────────────────────
  // An object literal carrying BOTH a route-ish field and a label-ish field is a
  // destination by any other name. Looking for the PAIR rather than for either
  // half is what keeps this quiet: a link list with only hrefs is a link list.
  const DESTINATION_SHAPE = /\{[^{}]*\b(?:href|route|path)\s*:[^{}]*\b(?:labelKey|menuLabel|labelId)\s*:[^{}]*\}/;

  for (const file of [...texts.keys()].filter(source)) {
    const rel = file.slice('frontend/'.length);
    if (ALLOWED.has(rel)) continue;
    const source = texts.get(file);
    if (DESTINATION_SHAPE.test(source)) {
      fail(
        `[one-declaration] ${rel} declares an object with both a route and a label.\n` +
        '    A destination belongs in src/lib/navGroups.ts. If this genuinely cannot,\n' +
        "    add it to ALLOWED in this script with the reason written out.",
      );
    }
  }

  // ── 2 · No duplicate labels ────────────────────────────────────────────────
  const groupBlock = registrySource.match(/export const NAV_GROUPS[\s\S]*?\n\];/);
  if (!groupBlock) fail('[registry] NAV_GROUPS could not be located in navGroups.ts.');

  const labelKeys = [...(groupBlock?.[0] ?? '').matchAll(/labelKey:\s*'([^']+)'/g)].map((m) => m[1]);
  const seenLabels = new Set();
  for (const key of labelKeys) {
    if (seenLabels.has(key)) fail(`[duplicate-label] Two destinations resolve to \`${key}\`. One name, one row.`);
    seenLabels.add(key);
  }

  // ── 3 · No marketing href in the app rail ──────────────────────────────────
  // The exact bug this whole PRD exists to undo: the authenticated rail rendering
  // nine rows that navigated OUT of the product into marketing pages.
  // Only the EXPLAINER rows. `/marketplace` is both a public page and an app
  // destination — one place with one name — and flagging that would be flagging
  // the unification itself. What must never happen is a rail row pointing at a
  // `panel: true` row, i.e. at a page that exists to describe the product rather
  // than to be it.
  const marketingHrefs = new Set(
    [...registrySource.matchAll(/marketingHref:\s*'([^']+)',[\s\S]{0,300}?panel:\s*true/g)].map((m) => m[1]),
  );
  /**
   * …EXCEPT where the rail row and the public row are the same destination.
   *
   * The rule above catches a rail row that navigates a signed-in person OUT of
   * the product into a page describing it. `/embedded` is not that: the route is
   * the surface AND its own explainer, self-gating on a workspace, so the public
   * row and the rail row share one URL on purpose (§11.4.5, "one implementation,
   * two shells", taken literally). The exemption is not "same href" — that is the
   * bug — it is "same href AND the public row declares `groupId` for the rail row
   * that owns it", which is a sentence somebody had to write down.
   */
  const selfFacedHrefs = new Set(
    [...referenceSourceForSelfFace(registrySource)].filter(Boolean),
  );
  function referenceSourceForSelfFace(source) {
    const hrefs = [];
    for (const row of source.matchAll(/\{[^{}]*marketingHref:\s*'([^']+)'[^{}]*\}/g)) {
      const [text, href] = row;
      const appHref = text.match(/appHref:\s*'([^']+)'/)?.[1];
      if (appHref === href && /groupId:\s*'[^']+'/.test(text)) hrefs.push(href);
    }
    return hrefs;
  }
  const groupHrefs = [...(groupBlock?.[0] ?? '').matchAll(/href:\s*'([^']+)'/g)].map((m) => m[1]);
  for (const href of groupHrefs) {
    if (marketingHrefs.has(href) && !selfFacedHrefs.has(href)) {
      fail(
        `[marketing-href] A NAV_GROUPS row points at \`${href}\`, which is a reference page.\n` +
        '    Point it at the in-app destination; the explainer belongs in REFERENCE_DESTINATIONS.',
      );
    }
  }

  // ── 4 · Every seat has a hue, and no two share one ─────────────────────────
  const seatsSource = texts.get('frontend/src/lib/seats.ts');
  const cssSource = texts.get('frontend/src/app/globals.css');

  const seatList = [...(seatsSource.match(/export const SEATS = \[[\s\S]*?\] as const;/)?.[0] ?? '')
    .matchAll(/'([^']+)'/g)].map((m) => m[1]);
  if (seatList.length === 0) fail('[seats] SEATS could not be located in seats.ts.');

  const seatVars = new Map(
    [...seatsSource.matchAll(/^\s{2}([A-Za-z]+):\s*'(--seat-[a-z-]+)',/gm)].map((m) => [m[1], m[2]]),
  );

  const hueByVar = new Map();
  for (const seat of seatList) {
    const variable = seatVars.get(seat);
    if (!variable) {
      fail(`[seat-hue] Seat \`${seat}\` has no --seat-* mapping in lib/seats.ts.`);
      continue;
    }
    const declared = cssSource.match(new RegExp(`^\\s*${variable}:\\s*([^;]+);`, 'm'));
    if (!declared) {
      fail(`[seat-hue] \`${variable}\` is not declared in globals.css. Every seat needs a hue in both themes.`);
      continue;
    }
    const value = declared[1].trim();
    if (hueByVar.has(value)) {
      fail(
        `[seat-hue] \`${variable}\` and \`${hueByVar.get(value)}\` both resolve to ${value}.\n` +
        '    Two seats sharing a hue defeats the point: the badge stops identifying anyone.',
      );
    }
    hueByVar.set(value, variable);
  }

  // ── 5 · Every reference row resolves ───────────────────────────────────────
  const referenceBlock = registrySource.match(/export const PUBLIC_DESTINATIONS[\s\S]*?\n\];/)?.[0] ?? '';
  if (!referenceBlock) fail('[registry] PUBLIC_DESTINATIONS could not be located in navGroups.ts.');
  const copy = JSON.parse(texts.get(EN));
  const domainCopy = copy?.burnrateMarketing?.domains ?? {};

  const seenHrefs = new Set();
  for (const href of [...referenceBlock.matchAll(/marketingHref:\s*'([^']+)'/g)].map((m) => m[1])) {
    if (seenHrefs.has(href)) fail(`[reference] Two public rows claim \`${href}\`. A URL has one owner.`);
    seenHrefs.add(href);
  }
  for (const copyId of [...referenceBlock.matchAll(/copyId:\s*'([^']+)'/g)].map((m) => m[1])) {
    if (!domainCopy[copyId]) {
      fail(`[reference] \`${copyId}\` has no copy under burnrateMarketing.domains in en.json.`);
    }
  }

  // Every footer column id must be a row. A footer that lists an id nobody
  // declares renders a shorter column and says nothing about why.
  const declaredIds = new Set([...referenceBlock.matchAll(/\bid:\s*'([^']+)'/g)].map((m) => m[1]));
  const footerBlock = registrySource.match(/export const FOOTER_COLUMNS[\s\S]*?\n\];/)?.[0] ?? '';
  for (const column of footerBlock.matchAll(/ids:\s*\[([^\]]*)\]/g)) {
    for (const [, id] of column[1].matchAll(/'([^']+)'/g)) {
      if (!declaredIds.has(id)) fail(`[footer] Footer column lists \`${id}\`, which is not a public destination.`);
    }
  }

  // A row placed in a Product ▾ column renders NOWHERE unless something else
  // carries it, and that is invisible from the array it is written in. The
  // Product menu is a projection of `NAV_GROUPS` (`productFacesFor` →
  // `groupsForStage`), not of `placement`, so a product-column row reaches the
  // menu only by declaring the `groupId` of a rail row. Without one it survives
  // on `/features` instead — but ONLY if `kind` is `domain` or `foundation`,
  // because `REFERENCE_DESTINATIONS` filters `link` rows out. So a `link` row in
  // a product column with no `groupId` is advertised in exactly one place, the
  // footer, which is how Studio shipped with no entry point anybody found.
  //
  // Learn columns and `bar` need no such rule: both are read straight off
  // `placement` by `columnOf`, so declaring one is enough to render it.
  const PRODUCT_PLACEMENTS = new Set(['idea', 'make', 'run']);
  for (const row of referenceBlock.matchAll(/\{[^{}]*\bid:\s*'([^']+)'[^{}]*\}/g)) {
    const [text, id] = row;
    const placement = text.match(/placement:\s*'([^']+)'/)?.[1];
    if (!PRODUCT_PLACEMENTS.has(placement)) continue;
    if (/groupId:\s*'[^']+'/.test(text)) continue;
    if (!/kind:\s*'link'/.test(text)) continue;
    fail(
      `[placement] \`${id}\` sits in the Product column \`${placement}\` as kind \`link\` with no \`groupId\`,\n` +
      '    so it renders in no menu and is filtered out of /features — the footer would be its only\n' +
      "    entry point. Give it `placement: 'bar'`, or a Learn column, or bind it to a NAV_GROUPS row.",
    );
  }

  // Two public pages may not claim the same rail row. The Product menu links a
  // destination to whichever page is bound to it, so a duplicate `groupId` would
  // pick a winner silently — and `/product-management` vs `/survival-focused-agile`
  // for "Projects" is exactly the case where the silent pick would be wrong.
  const boundGroups = new Set();
  for (const row of referenceBlock.matchAll(/groupId:\s*'([^']+)'/g)) {
    const id = row[1];
    if (boundGroups.has(id)) {
      fail(`[public-face] Two public pages both claim to be the face of \`${id}\`. A row has one.`);
    }
    boundGroups.add(id);
    if (!(groupBlock?.[0] ?? '').includes(`id: '${id}'`)) {
      fail(`[public-face] A public page is bound to \`${id}\`, which is not a NAV_GROUPS row.`);
    }
  }

  // ── 6 · The registry does not hold a second copy of a page's own structure ──
  // The panel's index rail used to be a `sections:` array on the registry row,
  // checked here against the route's source. That check is gone because the thing
  // it guarded against cannot happen any more: a reference page hands
  // `ReferencePage` the SAME array it renders its anchored bands from, so the rail
  // and the page are one declaration rather than two kept in step by a script.
  // What IS still worth asserting is that nobody puts the second copy back —
  // especially since the registry form could never express a page whose sections
  // are data (`/integrations`' categories, `/tools/<id>`'s diagnostics).
  if (/\n\s*sections:\s*\[/.test(referenceBlock)) {
    fail(
      '[sections] A public row declares `sections`. The index rail belongs to the PAGE —\n'
      + '    pass it to `ReferencePage`, which publishes it via lib/referenceChrome.\n'
      + '    A registry copy can drift from the anchors and cannot describe a data-shaped page.',
    );
  }

  // ── report ─────────────────────────────────────────────────────────────────
  return failures;
}

export const destinationsRule = {
  id: 'check:destinations', scope: 'repo', whole: true, targets: ['frontend/src'],
  accepts: path => source(path) || required.includes(path), support: path => path === EN,
  ready: texts => required.every(path => texts.has(path)), run: destinations,
};
