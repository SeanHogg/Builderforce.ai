/**
 * rules/support/uiLiterals.mjs — THE detection of the two UI literals the design system forbids, shared by
 * the frontend guards and the run delta (one implementation, two consumers):
 *
 *  - hard-coded user-facing STRINGS: `frontend/scripts/check-hardcoded-strings.mjs` (the edit hook and the CI
 *    ratchet) and the run-delta rule `hardcoded-ui-string`;
 *  - literal COLOURS: `frontend/scripts/check-design-scale.mjs` (the hex and theme-locked-colour ratchets) and
 *    the run-delta rule `hardcoded-colour`, including WHERE a literal colour is correct ({@link COLOUR_EXEMPT}).
 *
 * Plain ESM with a `.d.mts` beside it, so a node script imports it without a TypeScript loader and a Worker
 * bundle imports it as source. Pure: no I/O, no globals; every regex with state is cloned per call.
 */

/** The attributes whose literal value a person reads. */
export const UI_TEXT_ATTRIBUTES = Object.freeze(['placeholder', 'aria-label', 'title', 'alt']);

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * How an attribute name is bounded on its left (`findHardcodedStrings`' `boundary`):
 *  - `word` (the default, the frontend guard's reading as it has always run): `\b`, so `data-title="…"` reads as `title`;
 *  - `own` (the run-delta rule's scoped reading): `(?<![\w-])`, so a `data-*` attribute is data for code, never copy.
 */
const ATTRIBUTE_BOUNDARY = Object.freeze({ word: String.raw`\b`, own: String.raw`(?<![\w-])` });

// A. Human-facing attribute literals with a double-quoted string value.
const attrPattern = (attributes, boundary) =>
  new RegExp(String.raw`${ATTRIBUTE_BOUNDARY[boundary]}(${attributes.map(escapeRegex).join('|')})\s*=\s*"([^"{}]*[A-Za-z]{2,}[^"{}]*)"`);
const DEFAULT_ATTR_RE = attrPattern(UI_TEXT_ATTRIBUTES, 'word');
// B. JSX text nodes: >text< with letters and no braces/tags inside.
// The `>` must not be the tail of an ARROW (`list.find((s) => s.kind === 'hero')?.cta && <button` reads as a text node otherwise).
const TEXT_RE = /(?<!=)>\s*([^<>{}]*[A-Za-z]{2,}[^<>{}]*?)\s*</;

const isNoise = (s) => {
  const t = s.trim();
  if (t.length < 2) return true;
  if (!/[A-Za-z]/.test(t)) return true;
  // single lowercase token with no space: likely code/enum/units (px, flex, id)
  if (!/\s/.test(t) && /^[a-z][a-z0-9_-]*$/.test(t)) return true;
  // looks like a CSS var / url / path / import
  if (/^(var\(|https?:|\/|\.\/|@)/.test(t)) return true;
  // Reads as CODE, not as a sentence; every one of these tokens is unambiguous.
  if (/(===|!==|=>|\?\.|&&|\|\||\)\s*[;,)]|\bconst\b|\breturn\b)/.test(t)) return true;
  return false;
};

// TYPE-LEVEL lines are not JSX: a generic argument (`Promise<void>`) looks like a JSX text node to the `>text<` heuristic.
const TYPE_DECL_RE = /^\s*(export\s+)?(declare\s+)?(interface|type)\s+[A-Za-z_$]/;
const GENERIC_RE = /[A-Za-z_$][A-Za-z0-9_$.]*\s*<[^<>]*>/;

/** Whether the string heuristic applies to this path at all (UI source, not i18n catalogs, tests or declarations). */
export const isGuardedPath = (path) => {
  const p = path.replace(/\\/g, '/');
  return /\.(tsx|jsx)$/i.test(p) && !/\/i18n\/|\.(test|spec)\.|\.d\.ts$/i.test(p);
};

/**
 * Suspected hard-coded user-facing strings in one source text: JSX text nodes with letters and NO braces, and
 * human-facing attribute literals given a double-quoted string (`attributes`, default {@link UI_TEXT_ATTRIBUTES}), their
 * names bounded as `boundary` says ({@link ATTRIBUTE_BOUNDARY}, default `word`).
 */
export function findHardcodedStrings(src, options = {}) {
  const boundary = options.boundary ?? 'word';
  const attrRe = options.attributes || boundary !== 'word' ? attrPattern(options.attributes ?? UI_TEXT_ATTRIBUTES, boundary) : DEFAULT_ATTR_RE;
  const findings = [];
  const lines = src.split('\n');
  let typeBlockDepth = 0;
  let inTypeDecl = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue; // comment line

    // Track `interface X { ... }` / `type X = { ... }` bodies and skip them wholesale.
    if (!inTypeDecl && TYPE_DECL_RE.test(line)) {
      inTypeDecl = true;
      typeBlockDepth = 0;
    }
    if (inTypeDecl) {
      for (const ch of line) {
        if (ch === '{') typeBlockDepth++;
        else if (ch === '}') typeBlockDepth--;
      }
      // A declaration ends at its closing brace, or at the `;` of a brace-less one-liner (`type Id = string;`).
      if (typeBlockDepth <= 0 && (/[};]\s*$/.test(line) || !/[{]/.test(line))) inTypeDecl = false;
      continue;
    }

    // A standalone type annotation elsewhere: no JSX tag on the line, but a generic argument that mimics one.
    if (GENERIC_RE.test(line) && !/<\/|\/>/.test(line)) continue;
    const a = attrRe.exec(line);
    if (a && !isNoise(a[2])) findings.push({ ln: i + 1, kind: a[1], text: a[2].trim() });
    const b = TEXT_RE.exec(line);
    if (b && !isNoise(b[1]) && !/\bt\(|\btc\(|\bt\.rich\(/.test(line)) findings.push({ ln: i + 1, kind: 'jsx-text', text: b[1].trim() });
  }
  return findings;
}

/**
 * Files a literal colour is CORRECT in, each with a reason, as paths relative to the frontend's `src/`
 * (`frontend/scripts/check-design-scale.mjs` tests its `rel`; the run-delta rule tests the repo path against each entry
 * anchored at {@link COLOUR_EXEMPT_ROOT}, see {@link repoColourExempt}).
 *
 * `globals.css` is where both themes are declared, so every literal in the
 * product ultimately lives there — that is the point of it. The board declares
 * its own palette by convention (§2.6 rule 9), and marketing/brand assets carry
 * fixed brand colours that must not flip with the viewer's theme.
 */
export const COLOUR_EXEMPT = Object.freeze([
  // ---- Where the tokens themselves are declared -------------------------
  /^app\/globals\.css$/,
  /^app\/[^/]*\.css$/,
  /\.test\.(tsx?|css)$/,
  // §2.6 rule 9: "the board declares its own palette." This file is the board's
  // `globals.css` — it declares the whole `--canvas-*` family for BOTH themes
  // (light at the top, dark in the block near the end), for the reason recorded
  // in its own header: derived from the shell's light tokens, the board, its
  // cards and its panels collapsed into one flat sheet. Exempt on the same
  // grounds as `globals.css`: a token has to be declared somewhere, and this is
  // where the canvas's are.
  // ...and the per-surface sheets it was split into (`styles/*.module.css`): the
  // same palette, moved, not new literals.
  /^components\/creation-canvas\/(CreationCanvas\.module\.css|styles\/[^/]+\.module\.css)$/,
  // The landing hero is a LIT SCENE in both themes, so it overrides the shell's
  // ink inside itself. Same grounds as the board: a scope that declares its own
  // palette has to state values, and an override written as `var()` of the thing
  // it overrides is a cycle that strips the token from every descendant.
  /^components\/home\/LandingCanvasHero\.module\.css$/,

  // ---- Documents opened OUTSIDE this app --------------------------------
  // Nothing here is rendered by our stylesheet, so `var(--x)` resolves to
  // nothing: a print sheet composed in an isolated iframe, a downloadable
  // landing page or SCORM package, a data-URL poster, a QR the scanner reads.
  /^lib\/printDocument\.ts$/,
  /^lib\/creationDeliverables\.ts$/,
  /^lib\/courseLms\.ts$/,
  /^lib\/renderedSvg\.ts$/,
  /^lib\/gamePoster\.ts$/,
  /^lib\/creativeGeometry\.ts$/,
  // An `.excalidraw` scene is opened by Excalidraw, not by us: its element
  // defaults (`strokeColor`, `viewBackgroundColor`) are values THAT app reads,
  // and a `var(--x)` written into one resolves to nothing there.
  /^lib\/diagramExcalidraw\.ts$/,
  // The SVG READER, on the other side of the same seam: its only hex is
  // `fill !== '#fff'`, a comparison against SVG's OWN default fill, applied to an
  // attribute read out of somebody else's exported document to decide whether a
  // fill is worth carrying onto the vertex. Nothing is painted here, and no theme
  // has an opinion about what the SVG spec's default is.
  /^lib\/diagramSvg\.ts$/,
  // The résumé MINIATURE on the blog's template gallery. It draws the same printed
  // sheet `canvasResumeRenderer` emits — already exempt on these grounds — at 104px
  // wide: `--paper` is the document's own variable, and its `#fff` is the paper the
  // sheet is printed on, which must not flip with the reader's theme.
  /^components\/blog\/BlogResumeTemplates\.module\.css$/,
  /^lib\/qrCode\.ts$/,
  /^components\/builder\/QrCode\.tsx$/,
  // A résumé is PAPER. This composes the standalone `<!doctype html>` document that
  // is printed, exported to PDF and served into a third-party embed, so none of our
  // tokens are declared where it renders — and its page must stay white with black
  // ink whether or not the person who exported it had dark mode on.
  /^lib\/canvasResumeRenderer\.ts$/,
  // The Value-outcomes SALES BRIEF. `renderSalesBriefHtml` composes a standalone
  // `<!doctype html>` deck that is downloaded, opened in a browser tab of its own and
  // printed to PDF for a buyer — none of our tokens are declared where it renders, and
  // a printed slide must stay dark ink on white paper whatever theme exported it.
  /^lib\/outcomeSalesBriefExport\.ts$/,
  // The RFP proposal is one of those documents; these two hold its palette and
  // the iframe it previews in.
  /^components\/rfp\/RfpContent\.tsx$/,
  /^app\/projects\/rfp\/\[id\]\/RfpDetailClient\.tsx$/,
  // The click-to-source overlay, injected as a `<script>` into the USER'S dev-server
  // document. It draws a selection outline over THEIR app, where none of our tokens
  // are declared, so `var(--accent)` there resolves to nothing and the outline — the
  // one thing the feature renders — becomes invisible. Its blue is the overlay's own,
  // for the same reason `DevicePreview`'s bezel is the phone's.
  /^lib\/visualEditor\.ts$/,

  // ---- Colour that is not ours to theme ---------------------------------
  // A consumer that cannot read a variable: `<input type="color">` takes a
  // literal `#rrggbb` and nothing else, so the pen tray's swatch states the hex
  // of the default stroke token until the author picks a colour of their own —
  // which we then persist as THEIR value. One constant, `DRAWING_FALLBACK_HEX`,
  // declared in `canvasNodeHelpers.ts` since the CreationCanvas split.
  /^components\/creation-canvas\/canvasNodeHelpers\.ts$/,
  // The document editor's text-colour swatch, on the same grounds: one named
  // constant, `TEXT_COLOR_FALLBACK_HEX`, until the author picks a colour of
  // their own, which is then persisted as theirs.
  /^components\/creation-canvas\/DocumentEditor\.tsx$/,
  // Third-party BRAND marks. WhatsApp green is WhatsApp's; it does not flip
  // because the viewer picked light mode.
  /^app\/agents\/integrations\/page\.tsx$/,
  // A deterministic brand cover, drawn as an SVG from the post's slug. Fixed
  // brand colours, by design — it is an image, not a surface.
  /^components\/blog\/BlogCover\.tsx$/,
  // Physical devices: a phone's bezel and its dead screen are the phone's.
  /^components\/builder\/DevicePreview\.tsx$/,
  // A 3D SCENE, painted by WebGL. Every hex in here is a `meshStandardMaterial`
  // colour, an emissive, a sky or a walker — values Three.js reads as numbers
  // and puts in a shader, where no stylesheet has ever been. `var(--accent)`
  // handed to a material is not a colour at all: three.js parses it as a failed
  // colour string and the prop renders black, which is the first class of
  // mistake this list exists to record (a consumer that never reads our CSS).
  // The palette a SPACE is authored in is also the author's own data, carried on
  // each prop — see `PROP_KIND_DEFAULTS` in the contract — so these are its
  // defaults, not the shell's theme.
  /^components\/creation-canvas\/world3d\/[^/]+\.tsx$/,
  // The SAME scene's palette, one file up the import: `ROOM_PALETTES` is the
  // room's light and dark art direction, and every value in it is handed to a
  // `meshStandardMaterial`, a `<fog>` or a light in `RoomScene`/`CanvasRoomSurface`
  // — three.js parses a colour STRING, so `var(--floor)` reaches it as a failed
  // parse and paints black. It is a `.ts` rather than a `.tsx` only because the
  // seating maths it sits beside is pure; the exemption is for the same reason as
  // the entry above, not a second one. Note what is NOT exempt with it: the DOM
  // chrome around the canvas (`CanvasRoomSurface.module.css`) and the drei `Html`
  // overlays inside it are real elements, they read real tokens, and they are held
  // to the same rule as every other surface.
  /^lib\/canvas\/roomSeating\.ts$/,

  // ---- Colour the AUTHOR picks, persisted as data -----------------------
  // The value is written into the object and rendered back as-is, and the
  // control that picks it (`<input type="color">`) accepts only `#rrggbb`.
  /^domains\/canvas\/domain\/authoredColors\.ts$/,
  /^components\/canvas\/canvasModel\.ts$/,
  // The résumé TEMPLATE CATALOG. Every entry's `accent`/`paper`/`ink` is the
  // document's own palette — persisted onto the résumé, editable by its author, and
  // rendered into an exported PDF. "Executive taupe" is taupe because the template is
  // taupe; it does not become something else when the viewer picks dark mode.
  /^lib\/canvasResume\.ts$/,
  // The VIDEO RÉSUMÉ template catalog, on exactly the same grounds. Each entry's
  // four-colour palette is the film's own art direction — persisted onto the
  // object, editable by its author, and burned into an exported MP4 that plays
  // in a player which has never heard of our themes.
  /^lib\/videoResumeTemplates\.ts$/,

  // ---- Consumers that never read a stylesheet ---------------------------
  // xterm renders to its own canvas from a plain JS theme object.
  /^components\/Terminal\.tsx$/,
  // Frames painted into a `<canvas>` 2D context and encoded into the video file.
  // `context.fillStyle` takes a colour, and `var(--x)` is not one — it paints
  // nothing and the caption disappears from the export.
  /^lib\/canvasVideoRender\.ts$/,
  // `theme-color` is a meta tag the browser chrome reads before any CSS exists.
  /^app\/layout\.tsx$/,
  // The two candidate inks of a luminance test — arguments to arithmetic, not
  // a styling choice.
  /^lib\/contrastText\.ts$/,
  // BRAND-COLOUR CAPTURE, on both sides of the same seam. Every hex here is a
  // colour the AUTHOR picks and we persist — read off their logo's pixels, or
  // typed into a native `<input type="color">`, which accepts `#rrggbb` and
  // nothing else. The value is then rendered into a co-branded proposal opened
  // OUTSIDE this app, where no token of ours resolves. Same reason as the
  // drawing tray's fallback hex two entries up.
  /^lib\/brandPalette\.ts$/,
]);

/** Where {@link COLOUR_EXEMPT}'s paths sit in the repository: the frontend's `src/`, the root the design-scale guard reads from. */
export const COLOUR_EXEMPT_ROOT = 'frontend/src/';

/**
 * One {@link COLOUR_EXEMPT} entry as a REPO-path regex source: an anchored entry (`^lib/qrCode\.ts$`) is anchored at
 * {@link COLOUR_EXEMPT_ROOT} (`^frontend/src/lib/qrCode\.ts$`), so it names that one file and never the same suffix under
 * another package's or tenant's `src/`; an unanchored one (`\.test\.(tsx?|css)$`, a test file anywhere) is kept as is.
 */
export const repoColourExempt = (re) =>
  re.source.startsWith('^') ? `^${escapeRegex(COLOUR_EXEMPT_ROOT)}${re.source.slice(1)}` : re.source;

/** A 3-, 4-, 6- or 8-digit hex colour, not part of a longer identifier. */
const LITERAL_HEX = /(?<![\w&])#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;

/**
 * A colour slot: a property that carries ink, ground or edge (`color`, `background`, `border*`, `fill`, `stroke`),
 * capturing its value. `box-shadow` / `text-shadow` are deliberately absent: a shadow is a depth cue, not a hue.
 */
const COLOUR_SLOT =
  /(?<![\w-])(?:color|background|background-color|backgroundColor|borderColor|border-color|border|border-(?:top|right|bottom|left)(?:-color)?|border(?:Top|Right|Bottom|Left)(?:Color)?|fill|stroke)\s*:\s*([^;}\n]*)/g;
/** The functional colour notations, at the start of their argument list. */
const COLOUR_FUNCTION = /(?<![\w-])(?:rgba?|hsla?)\(\s*[0-9]/;
/** A `var(--x, …)` fallback: it never paints when the token exists, and the token guard owns undeclared ones. */
const VAR_FALLBACK = /var\(\s*--[a-zA-Z0-9_-]+\s*,[^)]*\)/g;
/** A gradient or wash: a scrim is the same on both stocks. */
const GRADIENT = /(?:linear|radial|conic)-gradient\([^)]*\)?/g;
/** A numeric character reference (`'#124;'`, Mermaid's escape for `|`): `#` + digits + `;` as a whole string is not a colour. */
const CHARACTER_REFERENCE = /(['"`])#\d+;\1/g;
/** A CSS custom-property DECLARATION (`--surface: #222;`): its value defines a token, it is never a literal in use. */
const TOKEN_DECLARATION = /(?<![\w-])--[\w-]+\s*:[^;{}]*/g;
/** After a `#…` that may be an id SELECTOR (`#add-button {`, `#a, #b`, `#a:hover`): the next selector character. */
const SELECTOR_FOLLOW = /^[-{,.:\s]/;

const fresh = (re) => new RegExp(re.source, re.flags);

/** `text` with every numeric character reference blanked to as many spaces, so offsets hold and its digits never read as a hex. */
export const blankCharacterReferences = (text) => text.replace(fresh(CHARACTER_REFERENCE), (m) => ' '.repeat(m.length));

/** `[from, to)` spans of every match of `re` in `text`. */
const spans = (text, re) => [...text.matchAll(fresh(re))].map((m) => [m.index, m.index + m[0].length]);
const within = (ranges, at) => ranges.some(([from, to]) => at >= from && at < to);

/** A `#…` ending at `end` in id-selector position: a selector character follows and the next `{ ; }` is a `{`. */
function inSelector(text, end) {
  if (!SELECTOR_FOLLOW.test(text.slice(end, end + 1))) return false;
  const next = /[{;}]/.exec(text.slice(end, end + 400));
  return next !== null && next[0] === '{';
}

/**
 * Every hex in `text` (character references already blanked), `{ index, length, literal }`. `hex` says which:
 *  - `any` (the default, the design-scale guard's reading as it has always run): every hex, wherever it sits;
 *  - `painting` (the run-delta rule's scoped reading): only a hex that PAINTS — not in a `var()` fallback, not in a
 *    custom-property declaration (a token definition), not an id selector.
 */
function literalHexes(text, hex = 'any') {
  const exempt = hex === 'painting' ? [...spans(text, VAR_FALLBACK), ...spans(text, TOKEN_DECLARATION)] : [];
  const out = [];
  for (const m of text.matchAll(fresh(LITERAL_HEX))) {
    const end = m.index + m[0].length;
    if (hex === 'painting' && (within(exempt, m.index) || inSelector(text, end))) continue;
    out.push({ index: m.index, length: m[0].length, literal: m[0].toLowerCase() });
  }
  return out;
}

/** Whether `text` (character references already blanked) holds a hex colour ({@link literalHexes}; `options.hex`, default `any`). */
export const hasLiteralHex = (text, options = {}) => literalHexes(text, options.hex).length > 0;

/**
 * Colour SLOTS whose value is a functional colour (`background: rgba(34,197,94,0.12)`), outside a `var()` fallback
 * and outside a gradient: `{ index, slot }`, where `slot` is the whole `property: value` match.
 */
export function lockedColourSlots(text) {
  const out = [];
  for (const match of text.matchAll(fresh(COLOUR_SLOT))) {
    const value = match[1].replace(fresh(VAR_FALLBACK), '').replace(fresh(GRADIENT), '');
    if (COLOUR_FUNCTION.test(value)) out.push({ index: match.index, slot: match[0] });
  }
  return out;
}

/** Offset of the `)` closing the `(` at `open`; the end of `text` when unbalanced. */
function closeParen(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return i;
  }
  return text.length - 1;
}

/**
 * The functional colour CALLS of every {@link lockedColourSlots} slot, each anchored on `rgb(…)` / `hsla(…)` and its
 * balanced parentheses only (not the rest of the slot), outside a `var()` fallback or a gradient.
 */
function lockedColourCalls(text) {
  const out = [];
  for (const match of text.matchAll(fresh(COLOUR_SLOT))) {
    const value = match[1];
    const start = match.index + match[0].length - value.length;
    const exempt = [...spans(value, VAR_FALLBACK), ...spans(value, GRADIENT)];
    for (const call of value.matchAll(new RegExp(COLOUR_FUNCTION.source, 'g'))) {
      if (within(exempt, call.index)) continue;
      const open = value.indexOf('(', call.index);
      out.push({ index: start + call.index, length: closeParen(value, open) - call.index + 1, literal: value.slice(call.index, open) });
    }
  }
  return out;
}

/**
 * Every literal colour in `text` (character references already blanked): a hex ({@link literalHexes}, scoped by
 * `options.hex`, default `any`) and a functional colour call in a colour slot ({@link lockedColourCalls}).
 * `{ index, length, literal }`, in offset order.
 */
export function colourLiterals(text, options = {}) {
  return [...literalHexes(text, options.hex), ...lockedColourCalls(text)].sort((a, b) => a.index - b.index);
}
