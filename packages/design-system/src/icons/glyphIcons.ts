/**
 * The GLYPH set: one 16x16 grid with per-element strokes, for the canvas rails, session bar, surface tabs and
 * composer, where a control is small and a stroke weight is chosen per shape. Unlike a LINE icon, the `<svg>` root
 * supplies only `fill="none"`, so a body states every stroke itself. A body is the markup INSIDE the `<svg>`.
 */
export const GLYPH_ICONS = {
  'minimap': '<rect x="1.5" y="2" width="13" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2 10.5 5.5 7l2.3 2.2L11 5.7l3 3" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/>',
  'clean-layout': '<rect x="1.75" y="2" width="4.25" height="4.25" rx=".8" fill="none" stroke="currentColor" stroke-width="1.25"/><rect x="10" y="2" width="4.25" height="4.25" rx=".8" fill="none" stroke="currentColor" stroke-width="1.25"/><rect x="1.75" y="9.75" width="4.25" height="4.25" rx=".8" fill="none" stroke="currentColor" stroke-width="1.25"/><rect x="10" y="9.75" width="4.25" height="4.25" rx=".8" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M8 1v14M1 8h14" stroke="currentColor" stroke-width="1" stroke-dasharray="1.3 1.3"/>',
  'three-d': '<path d="M8 1.4 14 4.6v6.8L8 14.6 2 11.4V4.6z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M2 4.6 8 7.9l6-3.3M8 7.9v6.7" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** The conversation surface: a speech bubble. Drawn on the same 16×16 grid as every
   *  other rail command so the surface switcher reads as one control, not three fonts. */
  'chat-surface': '<path d="M2 4.1a1.6 1.6 0 0 1 1.6-1.6h8.8A1.6 1.6 0 0 1 14 4.1v5.3a1.6 1.6 0 0 1-1.6 1.6H6.6L3.4 13.6v-2.6a1.6 1.6 0 0 1-1.4-1.6z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M5.2 6.1h5.6M5.2 8.4h3.4" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** The flat board: two connected nodes. The counterpart to `ThreeDIcon` — same objects,
   *  read on a plane instead of in a space. */
  'graph-surface': '<rect x="1.5" y="2" width="5.4" height="4" rx=".9" fill="none" stroke="currentColor" stroke-width="1.25"/><rect x="9.1" y="10" width="5.4" height="4" rx=".9" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.9 4h3.4a1.5 1.5 0 0 1 1.5 1.5V10" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** The app surface: a window with a play mark in it. Deliberately NOT a bare triangle —
   *  a play glyph beside "Board" and "Room" reads as "start something", and this tab
   *  answers the same question they do: what am I looking at. The frame is the answer. */
  'app-surface': '<rect x="1.6" y="2.6" width="12.8" height="10.8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M1.6 5.6h12.8" stroke="currentColor" stroke-width="1.1"/><path d="M6.6 7.9v3.2l2.9-1.6z" fill="currentColor"/>',
  'depth': '<path d="M8 1.6 14.4 5 8 8.4 1.6 5z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M2.4 8.2 8 11.1l5.6-2.9M2.4 11.4 8 14.3l5.6-2.9" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** Marquee-select: a dashed selection box with a pointer at its corner — the gesture the
   *  toggle hands the primary drag to, drawn as the gesture rather than as a cursor. */
  'marquee-select': '<rect x="1.6" y="1.6" width="9.6" height="9.6" rx=".8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 1.6"/><path d="M8.4 7.6 14.4 10l-2.5.9-.9 2.5z" fill="currentColor" stroke="currentColor" stroke-width=".9" stroke-linejoin="round"/>',
  'layer-guides': '<path d="M8 1.7 14.2 5 8 8.3 1.8 5z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M2.4 8.6 8 11.6l5.6-3" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="1.6 1.4" stroke-linejoin="round"/>',
  'drop-to-layers': '<path d="M8 1.6v6.2m0 0L5.7 5.6M8 7.8l2.3-2.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 9.6 14.2 12.6 8 15.6 1.8 12.6z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/>',
  'zoom-in': '<path d="M8 3.2v9.6M3.2 8h9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  'zoom-out': '<path d="M3.2 8h9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  'reset-view': '<path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M13.2 1.9v3h-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Frame the whole board — the phone rail's counterpart to React Flow's fit-view. */
  'fit-view': '<path d="M2 5.6V2.6h3M11 2.6h3v3M14 10.4v3h-3M5 13.4H2v-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="5.9" y="6.1" width="4.2" height="3.8" rx=".8" fill="none" stroke="currentColor" stroke-width="1.15"/>',
  /** Take the canvas full screen. */
  'fullscreen': '<path d="M2.2 6V2.2h3.8M10 2.2h3.8V6M13.8 10v3.8H10M6 13.8H2.2V10" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Leave full screen — the same corners, folded inwards. */
  'exit-fullscreen': '<path d="M6.2 2.4v3.8H2.4M9.8 2.4v3.8h3.8M13.6 9.8H9.8v3.8M6.2 13.6V9.8H2.4" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>',
  /** The stacked-sheets glyph for a canvas that publishes a file library. */
  'canvas-files': '<path d="M5.4 2.2h4l2.4 2.4v7a1 1 0 0 1-1 1H5.4a1 1 0 0 1-1-1v-8.4a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.2 2.4v2.4h2.4M6.4 8.2h3.2M6.4 10.2h3.2" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Connected cloud storage — a cloud over a folder, so it reads as "files that
   * are not on this machine" rather than as the session's own file library. */
  'canvas-drive': '<path d="M2.4 12.4V5.1a.9.9 0 0 1 .9-.9h2.9l1.2 1.4h4.3a.9.9 0 0 1 .9.9v5.9a.9.9 0 0 1-.9.9H3.3a.9.9 0 0 1-.9-.9Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.5 10.6a1.5 1.5 0 0 1 .3-2.97 2.1 2.1 0 0 1 4 .55 1.3 1.3 0 0 1-.3 2.42Z" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** An imported whiteboard: a board with sticky notes on it, and an arrow bringing
   *  one across. Deliberately NOT a Miro logo — the glyph names what the panel does
   *  (bring a board over) rather than borrowing another company's mark. */
  'canvas-miro': '<rect x="1.8" y="2.6" width="7.4" height="10.8" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3.9 5.2h3.2M3.9 7.6h3.2M3.9 10h1.8" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M11 8h3.3m-1.5-1.6L14.4 8l-1.6 1.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Connected social accounts: a share node — one source, several destinations,
   *  which is exactly what the panel behind it does. */
  'canvas-social': '<circle cx="11.6" cy="3.6" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="4.2" cy="8" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="11.6" cy="12.4" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6 7 9.9 4.7M6 9l3.9 2.3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>',
  /** Paid media: rising delivery plus the money that bought it. Deliberately unlike
   *  `canvas-social`'s share graph — the two sit next to each other on the rail
   *  and "post something" and "spend something" must not look like the same button. */
  'canvas-ads': '<path d="M2 13.5h12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><rect x="3" y="9" width="2.6" height="4.5" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="6.7" y="6.5" width="2.6" height="7" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="10.4" y="3.5" width="2.6" height="10" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  /** Step back through the canvas's own history. */
  'undo': '<path d="M3.1 6.4h6.3a3.6 3.6 0 0 1 0 7.2H6.2" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.8 3.5 2.9 6.4l2.9 2.9" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>',
  /** The same arc, mirrored — so the pair reads as one control with two directions. */
  'redo': '<path d="M12.9 6.4H6.6a3.6 3.6 0 0 0 0 7.2h3.2" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.2 3.5l2.9 2.9-2.9 2.9" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>',
  /** The outcome scorecard: measured bars with the trend drawn over them. It names a
   *  READING of this session, which is why it is not an arrow leaving the page. */
  /**
   * A path stepping between the cards on a board — the walkthrough of what was
   * generated. Deliberately not a question mark: this is not help, it is a tour of
   * the person's own work, and a `?` would file it under "I am confused".
   */
  'walkthrough': '<rect x="1.6" y="2.4" width="4.6" height="3.8" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="9.8" y="9.8" width="4.6" height="3.8" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6.9 4.3h2.2a1.6 1.6 0 0 1 1.6 1.6v4.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="1.8 1.5"/><circle cx="8.9" cy="11.7" r="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  'outcome-metrics': '<path d="M2 13.6h12" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M4.1 13.6v-3.4M8 13.6V7.4M11.9 13.6V9.1" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><path d="M3.4 6.6 7.2 3.4l2.4 2 3.1-2.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="1.7 1.4"/>',
  /** Diagnostics: a trace being read, not an alarm being raised. The report is usually
   *  clean, and a permanent warning triangle for a clean report is an alarm nobody reads. */
  'diagnostics': '<rect x="1.6" y="2.6" width="12.8" height="10.8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M3.4 8.6h2.2l1.3-2.9 1.6 5 1.1-2.1h2.9" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Start a call about this canvas: a headset, because the room is people talking about
   *  the thing on screen — not a telephone, which names a number rather than a session. */
  'start-call': '<path d="M3.2 9.4V8a4.8 4.8 0 0 1 9.6 0v1.4" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/><rect x="1.7" y="9" width="3" height="4.4" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><rect x="11.3" y="9" width="3" height="4.4" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>',
  /** Start a standup: a ring of people around a point — the circle the room seats,
   *  not the headset `start-call` draws. A standup is a shape people make. */
  'standup': '<circle cx="8" cy="8" r="1.4" fill="currentColor"/><circle cx="8" cy="2.6" r="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="13" cy="10.9" r="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="3" cy="10.9" r="1.5" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  /** Record a narrated walkthrough: a record dot inside the board's own frame.
   *  Deliberately NOT the headset `start-call` draws — a call is people
   *  talking to each other, a talktrack is one person recording the board. */
  'record-talktrack': '<rect x="1.6" y="2.9" width="12.8" height="9.4" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="7.6" r="2.5" fill="currentColor"/>',
  /** Bring somebody in: a person with a plus. Deliberately NOT the share-node graph
   *  `canvas-social` draws — that one publishes to accounts, this one invites
   *  a human onto this board, and the two must not look like the same button. */
  'share-canvas': '<circle cx="6.2" cy="5.2" r="2.6" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M1.8 13.8a4.4 4.4 0 0 1 8.8 0" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path d="M12.6 5.4v4.2M14.7 7.5h-4.2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Send it out: a box with something leaving the top of it. Distinct from
   *  `share-canvas`, which brings a person IN to this board — this one puts the
   *  work somewhere strangers can reach, and the two are opposite directions on purpose. */
  /** PROVE: a target, because choosing a proof is choosing which question you are
   *  willing to spend money answering — and every proof states the number that
   *  would stop it. */
  'prove-idea': '<circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.25"/><circle cx="8" cy="8" r="2.6" fill="none" stroke="currentColor" stroke-width="1.25"/><circle cx="8" cy="8" r="1" fill="currentColor"/>',
  /** Put a mark on the board by hand. A nib with its stroke trailing behind it, so the
   *  glyph says "this leaves ink" rather than "this selects something". */
  'draw': '<path d="M10.6 2.5a1.5 1.5 0 0 1 2.12 2.12l-6.4 6.4-2.83.71.71-2.83Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.5 3.6l2.12 2.12" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path d="M2.6 14h10.8" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/>',
  /** Show the board to the room. A screen with a play mark inside it — deliberately NOT
   *  `run`'s bare triangle, because running the board and showing it
   *  running sit in the same group and must not be the same shape. */
  'present': '<rect x="1.9" y="3" width="12.2" height="8.2" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.6 5.9v3.4l3-1.7Z" fill="currentColor"/><path d="M5.6 13.6h4.8" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/>',
  'publish-canvas': '<path d="M2.4 9.9v2.7a1.4 1.4 0 0 0 1.4 1.4h8.4a1.4 1.4 0 0 0 1.4-1.4V9.9" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><path d="M8 10.6V2.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M5.1 5.1 8 2.2l2.9 2.9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Take this board to the surface that runs it. A solid triangle, not an outline: it is
   *  the one control on the command bar that STARTS something, and the difference between
   *  "play" and "step forward" at 16px is whether the shape is filled. */
  'run': '<path d="M4.6 3.1a.7.7 0 0 1 1.06-.6l6.9 4.28a.7.7 0 0 1 0 1.19l-6.9 4.28a.7.7 0 0 1-1.06-.6Z" fill="currentColor"/>',
  /** Fold the session bar down to what the canvas IS DOING. A chevron INTO the row it
   *  collapses, so the direction says where the controls go rather than merely that
   *  something happens. Its opposite is `expand-bar`. */
  'collapse-bar': '<path d="M9.8 4.2 6 8l3.8 3.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 3.4v9.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Bring the folded controls back. */
  'expand-bar': '<path d="M6.2 4.2 10 8l-3.8 3.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 3.4v9.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Open the object palette. The board's create action, and now the first command on the
   *  phone's single board rail rather than a `+` character floating on its own.
   *
   *  The plus is INSIDE a card, and that is the whole point: on the rail this button sits
   *  directly above zoom-in, which is a bare plus. Two identical strokes stacked on one
   *  toolbar is a toolbar with one command drawn twice, so this one says what it adds. */
  'add-object': '<rect x="1.8" y="2.6" width="12.4" height="10.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M8 5.6v5.2M5.4 8.2h5.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  /** Preview — the artifact as its reader sees it. An eye rather than a play triangle: Run
   *  is the triangle on this same bar, and two triangles that mean different things is the
   *  ambiguity the icon set exists to remove. */
  'preview-reading': '<path d="M1.4 8s2.5-4.3 6.6-4.3S14.6 8 14.6 8s-2.5 4.3-6.6 4.3S1.4 8 1.4 8Z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><circle cx="8" cy="8" r="1.9" fill="currentColor"/>',
  /** Console — what the artifact SAID while it ran. A prompt caret and a line, the shape
   *  every terminal in the product already uses. */
  'console-reading': '<rect x="1.6" y="2.6" width="12.8" height="10.8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M4.4 6.4 6.6 8.4l-2.2 2M8.6 10.7h3.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Desktop width. */
  'viewport-desktop': '<rect x="1.4" y="2.6" width="13.2" height="8.6" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M5.6 13.6h4.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Tablet width. */
  'viewport-tablet': '<rect x="3.2" y="1.8" width="9.6" height="12.4" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.9 12.2h2.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Phone width. Narrower than the tablet by more than a stroke, because at 15px two
   *  rounded rectangles a pixel apart are the same icon drawn twice. */
  'viewport-mobile': '<rect x="4.9" y="1.6" width="6.2" height="12.8" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M7.4 12.3h1.2" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** The universal-access glyph used by every canvas that publishes a text outline. */
  'accessible-outline': '<circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" stroke-width="1.25"/><circle cx="8" cy="3.9" r="1.15" fill="currentColor"/><path d="M4.6 6.1 8 6.9l3.4-.8M8 6.9v3.1l-1.5 3M8 10h1.4l1.5 3" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>',
  /**
   * The glyph for a surface — ONE map, for every surface, read by everything that draws one.
   *
   * ── WHY THIS MOVED OUT OF THE SWITCHER ───────────────────────────────────────────
   * The switcher owned a private map keyed by surface id, and it covered the three BOARD
   * surfaces because that is all a rail offers. Then a second consumer appeared:
   * `CanvasObjectSurfaceButton`, which opens an OBJECT surface from the object panel header —
   * a row of 25×25 icon slots. Having no glyph for `page`, `play`, `site` or `timeline`, it
   * rendered its LABEL instead, and "Open the site" in a 25px box overflowed across the
   * panel title, the close button and the tab strip beneath it. A worded control in an icon
   * slot is not a styling accident; it is what happens when the icon table only covers half
   * the registry and the other half has to improvise.
   *
   * So the map is complete and it lives beside neither consumer. It stays a COMPONENT map
   * rather than moving into `lib/canvasSurfaces.ts` on purpose: that registry is spec data
   * with no React in it, and putting JSX there would invert the dependency the whole seam
   * is built on.
   *
   * "Complete" has to be MAINTAINED, and it had already stopped being true: `world` and
   * `facilitate` reached the registry without glyphs and had been drawing their own initial
   * in a 25px slot ever since — the exact symptom the paragraph below describes, back again
   * the moment nobody checked. Both have glyphs now, alongside `room`.
   *
   * ── WHY THE FALLBACK STAYS ───────────────────────────────────────────────────────
   * A surface added to the registry without a glyph must degrade, not throw: the lookup
   * used to be read straight into `<Glyph />`, so following the registry's own documented
   * steps crashed the session bar. It now draws the first letter of the surface's name,
   * which is legible, pressable and obviously unfinished — the three things a crash is not.
   */
  const SURFACE_ICON: Partial<Record<CanvasSurfaceId, () => React.JSX.Element>> = {
  chat: ChatSurfaceIcon,
  graph: GraphSurfaceIcon,
  ideas: IdeasSurfaceIcon,
  knowledge: KnowledgeSurfaceIcon,
  scene3d: ThreeDIcon,
  model3d: ThreeDIcon,
  app: AppSurfaceIcon,
  operate: OperateSurfaceIcon,
  insights: InsightsSurfaceIcon,
  sessions: SessionsSurfaceIcon,
  launch: LaunchSurfaceIcon,
  room: RoomSurfaceIcon,
  calendar: CalendarSurfaceIcon,
  form: FormSurfaceIcon,
  page: PageSurfaceIcon,
  play: PlaySurfaceIcon,
  site: SiteSurfaceIcon,
  timeline: TimelineSurfaceIcon,
  world: WorldSurfaceIcon,
  facilitate: FacilitateSurfaceIcon,
  };
  
  /** A scratchpad: a page with a folded corner and two jotted lines, one of them short —
   *  the half-formed note an idea starts as, which is the surface's whole subject. */
  'ideas-surface': '<path d="M3.2 1.9h6.6l3 3v9.2H3.2z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.6 2.1v3h3" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M5.4 8.2h5.2M5.4 10.8h2.8" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><circle cx="11.2" cy="10.8" r="1" fill="currentColor"/>',
  /** What a folder knows — three linked nodes on two planes: facts connected are knowledge. */
  'knowledge-surface': '<path d="M4.2 4.4l7.2 1.4M4.2 4.4l3 7.4M11.4 5.8l-4.2 6" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><circle cx="4.2" cy="4.4" r="2" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="11.4" cy="5.8" r="1.6" fill="currentColor"/><circle cx="7.2" cy="11.8" r="1.8" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  /** What is running — a pulse line across a status light: the app, live, being watched. */
  'operate-surface': '<rect x="1.8" y="2.6" width="12.4" height="10.8" rx="2" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M3.6 9h2.2l1.2-2.6 1.8 4.4 1.2-1.8h2.4" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Putting it in front of people — a paper plane leaving a short trail. */
  'launch-surface': '<path d="M14.2 1.9L1.9 7.1l4.6 1.6 1.6 4.6z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.5 8.7l3.4-3.4" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M2.2 12.6l1.6-1.6M4.4 14.1l.9-.9" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** What the session is worth, read back — two bars, one rising. The same reading
   *  every widget card gives, small enough for a 16px tab. */
  'insights-surface': '<path d="M1.7 14.3V1.9" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M1.7 14.3h12.6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><rect x="4" y="9.4" width="2.1" height="4.2" rx=".5" fill="currentColor"/><rect x="7.6" y="6.6" width="2.1" height="7" rx=".5" fill="currentColor"/><rect x="11.2" y="4.1" width="2.1" height="9.5" rx=".5" fill="currentColor"/>',
  /** Watch how people used this — a play mark in a frame, small enough for a 16px tab. */
  'sessions-surface': '<rect x="1.8" y="3.4" width="12.4" height="9.2" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M6.4 6.1v3.8l3.4-1.9z" fill="currentColor"/>',
  /** A month: a grid under a header bar, which is the axis the flat board never had. */
  'calendar-surface': '<rect x="1.7" y="3" width="12.6" height="11" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M1.7 6.4h12.6M5.1 1.9v2.2M10.9 1.9v2.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><rect x="4.3" y="8.4" width="2.2" height="2.1" rx=".5" fill="currentColor"/><rect x="9.5" y="8.4" width="2.2" height="2.1" rx=".5" fill="currentColor"/>',
  /** A clipboard with lines — the form's axis is the questions people answer. */
  'form-surface': '<rect x="3" y="2.2" width="10" height="12" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M5.4 5.6h5.2M5.4 8.2h5.2M5.4 10.8h3.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** A sheet with a line of text on it — the page runtime's own axis is the measure. */
  'page-surface': '<path d="M3.4 1.9h6L12.8 5v9.1H3.4z" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/><path d="M9.2 2.1v3.2h3.4" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/><path d="M5.6 8.4h5M5.6 11h3.4" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** A running build: a play mark, unframed — the frame is what `app` uses. */
  'play-surface': '<circle cx="8" cy="8" r="6.1" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M6.5 5.4v5.2l4.2-2.6z" fill="currentColor"/>',
  /** Pages you move between, at a width you pick — a browser frame with a nav row. */
  'site-surface': '<rect x="1.7" y="3" width="12.6" height="10" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M1.7 6h12.6" stroke="currentColor" stroke-width="1.1"/><path d="M4.4 8.6h4.2M4.4 10.7h6.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** Time, as tracks — two rows of clip, which is the axis a card cannot draw. */
  'timeline-surface': '<rect x="1.7" y="4" width="7.4" height="3.2" rx=".9" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="5" y="8.8" width="9.3" height="3.2" rx=".9" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M1.7 2v12" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>',
  /** The people, not the work — a ring of bodies around a table seen from above.
   *  Deliberately not a headcount badge: the room's subject is that everyone is in
   *  the SAME place, which a circle says and a number does not. */
  'room-surface': '<circle cx="8" cy="8" r="2.5" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="8" cy="1.9" r="1.35" fill="currentColor"/><circle cx="13.3" cy="5" r="1.35" fill="currentColor"/><circle cx="13.3" cy="11" r="1.35" fill="currentColor"/><circle cx="8" cy="14.1" r="1.35" fill="currentColor"/><circle cx="2.7" cy="11" r="1.35" fill="currentColor"/><circle cx="2.7" cy="5" r="1.35" fill="currentColor"/>',
  /** A space you stand in: a horizon with something built on it. The counterpart to
   *  `ThreeDIcon`, which projects the board — this one is a PLACE. */
  'world-surface': '<path d="M1.4 11.6h13.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M4.3 11.6V7.2l3-1.7 3 1.7v4.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M11.2 11.6V9l1.9-1.1 1.5.9v2.8" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>',
  /** A tally in front of a room: three bars of different heights under a count line.
   *  What a facilitator is actually watching while a poll is open. */
  'facilitate-surface': '<path d="M1.7 2.4h12.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><rect x="2.6" y="9.2" width="2.6" height="4.6" rx=".6" fill="currentColor"/><rect x="6.7" y="5.8" width="2.6" height="8" rx=".6" fill="currentColor"/><rect x="10.8" y="7.9" width="2.6" height="5.9" rx=".6" fill="currentColor"/>',
  /** The composer's microphone: a solid capsule on a stand. */
  'mic-filled': '<rect x="6" y="2" width="4" height="7.5" rx="2" fill="currentColor"/><path d="M3.75 8a4.25 4.25 0 0 0 8.5 0M8 12.25V14" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>',
  /** Queue for after: a list with a waiting line, because it goes in line behind the run. */
  queue: '<path d="M3 4.5h10M3 8h10M3 11.5h5.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M11 10.25v2.5l1.75 1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>',
  /** Resolve (run-delta): a check in a circle. */
  resolve: '<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11"/><path d="M5 8.2l2 2 3.8-4.2"/></g>',
  /** Open details (run-delta): an arrow leaving a panel. */
  'open-details': '<g stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6.5" width="8" height="7" rx="1.5"/><path d="M6 10L13.5 2.5"/><path d="M9.5 2.5H13.5V6.5"/></g>',
} as const satisfies Readonly<Record<string, string>>;
