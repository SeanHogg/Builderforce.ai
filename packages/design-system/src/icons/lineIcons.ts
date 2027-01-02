/**
 * The LINE icon set: one 24x24 grid, drawn in `currentColor` strokes. The `<svg>` root supplies the stroke
 * (1.8, round caps and joins, no fill), so a body states only geometry, plus `fill="currentColor" stroke="none"`
 * where a shape is solid. A body is the markup INSIDE the `<svg>`: framework-free data, rendered by `/react`.
 */
export const LINE_ICONS = {
  'archive': '<rect x="3" y="5" width="18" height="4" rx="1"/><path d="M5 9v11h14V9M9 13h6"/>',
  'attachment': '<path d="m8.5 12.5 6-6a3 3 0 0 1 4.2 4.2l-8 8a5 5 0 0 1-7.1-7.1l8-8a2 2 0 0 1 2.8 2.8l-8 8"/>',
  'activity': '<path d="M3 12h4l2-6 4 12 2-6h6"/>',
  'alert': '<path d="M6 16.5h12l-1.6-2.1V10a4.4 4.4 0 0 0-8.8 0v4.4L6 16.5Z"/><path d="M10 19a2.2 2.2 0 0 0 4 0"/>',
  'cursor': '<path d="M5 4l6.5 16 2.4-6.6L20.5 11 5 4Z"/>',
  'database': '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/>',
  'eye': '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  'refresh': '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  'tablet': '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M11 18h2"/>',
  'apps': '<path d="M5 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM15 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM5 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1ZM15 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1Z"/>',
  /* Send. Straight up — the composer's own direction of travel, not the diagonal
  `arrow-up-right` that means "leave this page". */
  'arrow-up': '<path d="M12 19V5M5 12l7-7 7 7"/>',
  'arrow-up-right': '<path d="M7 17 17 7M9 7h8v8"/>',
  'automation': '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 11 15.5 7M8.5 13l7 4"/>',
  'billing': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h3"/>',
  /* A work board: three columns of unequal depth. Provider-neutral on purpose — Jira,
  Linear and GitHub Projects all read as this shape, and the provider rides in the label. */
  'board': '<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>',
  'cart': '<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2.5 3.5h3l2.4 11.2a1.8 1.8 0 0 0 1.8 1.4h7.6a1.8 1.8 0 0 0 1.8-1.4L21 7.5H6.2"/>',
  'brain': '<path d="M12 5.5A4 4 0 0 0 5.5 9a4 4 0 0 0 2 7.5A4 4 0 0 0 12 19M12 5.5A4 4 0 0 1 18.5 9a4 4 0 0 1-2 7.5A4 4 0 0 1 12 19M12 5.5V19M8 9.5h4M12 14.5h4"/>',
  /* Source control: a trunk and a branch merging back into it. Provider-neutral, like `board`. */
  'branch': '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M6 8.5v7M18 8.5a7 7 0 0 1-7 7H6"/>',
  'briefcase': '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18M10 12v2h4v-2"/>',
  'bulb': '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 11q.5.5.5 1.5h6q0-1 .5-1.5A6 6 0 0 0 12 3Z"/>',
  'calendar': '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  'camera': '<path d="M4 7h3l1.5-2h7L17 7h3v12H4V7Z"/><circle cx="12" cy="13" r="3.5"/>',
  'canvas': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 3v18M8 9h13"/>',
  'check': '<path d="m5 12 4 4L19 6"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'chevron-left': '<path d="m15 6-6 6 6 6"/>',
  'chevron-right': '<path d="m9 6 6 6-6 6"/>',
  'clock': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  'close': '<path d="m6 6 12 12M18 6 6 18"/>',
  'code': '<path d="m8 9-3 3 3 3M16 9l3 3-3 3M14 5l-4 14"/>',
  'copy': '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  /* A canvas card's three readings, drawn as the CURRENT one — a three-position control
  has to say which position it is in: full rows, one row plus a rule, or a dot. */
  'density-expanded': '<rect x="3.9" y="4.5" width="16.2" height="3.9" rx="1.5" fill="currentColor" stroke="none"/><rect x="3.9" y="10.2" width="16.2" height="3.9" rx="1.5" fill="currentColor" stroke="none" opacity=".55"/><rect x="3.9" y="15.9" width="16.2" height="3.9" rx="1.5" fill="currentColor" stroke="none" opacity=".3"/>',
  'density-minimized': '<circle cx="12" cy="12" r="4.6" fill="currentColor" stroke="none"/>',
  'density-preview': '<rect x="3.9" y="5.1" width="16.2" height="4.5" rx="1.5" fill="currentColor" stroke="none"/><path d="M3.9 14.4h16.2"/>',
  'document': '<path d="M6 2h8l4 4v16H6V2Z"/><path d="M14 2v5h5M9 12h6M9 16h6"/>',
  'download': '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 20h16"/>',
  /* Two columns of three dots — the grip a floating card exposes so it can be dragged
  off its computed position, the same pictogram every drag-and-drop UI already uses. */
  'drag-handle': '<circle cx="9" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.3" fill="currentColor" stroke="none"/>',
  'edit': '<path d="m14.5 5.5 4 4L8 20H4v-4L14.5 5.5ZM12.5 7.5l4 4"/>',
  'external-link': '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 13v6H5V6h6"/>',
  /* Widen / narrow a panel in place. Two arrows pushing a pair of walls apart, and the
  same pair pulling them together — the only pictogram people already read as "make
  this wider" without a label. */
  'expand-horizontal': '<path d="M4 5v14M20 5v14"/><path d="M8 12h8M11 9l-3 3 3 3M13 9l3 3-3 3"/>',
  'collapse-horizontal': '<path d="M4 5v14M20 5v14"/><path d="M6 12h5M13 12h5M8 9l3 3-3 3M16 9l-3 3 3 3"/>',
  'flag': '<path d="M5 21V4M5 5h12l-2 4 2 4H5"/>',
  'folder': '<path d="M3 6h7l2 2h9v11H3V6Z"/>',
  'heart': '<path d="M20.8 5.8a5 5 0 0 0-7.1 0L12 7.5l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21l8.8-8.1a5 5 0 0 0 0-7.1Z"/>',
  'home': '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9h13v-9M9.5 19v-5h5v5"/>',
  'image': '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m4 17 5-5 3 3 2-2 6 6"/>',
  'info': '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  /* Measure Town's: four bars, as the design draws the towns' icons (`tools` is Make's, `play` Run's, `megaphone` Reach's). */
  'insights': '<path d="M4 20V10m5.3 10V4m5.4 16v-7M20 20V7"/>',
  'key': '<circle cx="8" cy="12" r="4"/><path d="M12 12h9M17 12v3M20 12v2"/>',
  'knowledge': '<path d="M4 5.5A3.5 3.5 0 0 1 7.5 2H11v18H7.5A3.5 3.5 0 0 0 4 23V5.5ZM20 5.5A3.5 3.5 0 0 0 16.5 2H13v18h3.5A3.5 3.5 0 0 1 20 23V5.5Z"/>',
  'link': '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
  'lock': '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  'mail': '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/>',
  /* Open full screen: two corners pushed out along the diagonal. */
  'maximize': '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  'megaphone': '<path d="M4 10v4l3 .5V20h3v-5l9 4V5L7 9.5Z"/>',
  'menu': '<path d="M4 7h16M4 12h16M4 17h16"/>',
  'message': '<path d="M4 5h16v12H9l-5 4V5Z"/>',
  'mic': '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/>',
  /* "Not included" — the neutral partner to `check` in a comparison table. */
  'minus': '<path d="M5 12h14"/>',
  'mobile': '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  'monitor': '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 22h8M12 18v4"/>',
  'more-horizontal': '<circle cx="5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none"/>',
  'pause': '<path d="M9 5v14M15 5v14"/>',
  'people': '<path d="M16 20v-1.8a3.7 3.7 0 0 0-3.7-3.7H7.7A3.7 3.7 0 0 0 4 18.2V20"/><circle cx="10" cy="8" r="3.2"/><path d="M16 5.2a3.2 3.2 0 0 1 0 6.2M20 20v-1.8a3.7 3.7 0 0 0-2.8-3.6"/>',
  'person': '<circle cx="12" cy="8" r="4"/><path d="M4 21q0-8 8-8t8 8"/>',
  'pin': '<path d="m9 3 6 6M7 8l9 9M14 4l6 6-4 2-4 4-2 4-6-6 4-2 4-4 2-4ZM8 16l-5 5"/>',
  'play': '<path d="M7 4l13 8-13 8Z"/>',
  'plus': '<path d="M12 5v14M5 12h14"/>',
  'project': '<rect x="3.5" y="4" width="17" height="16" rx="2"/><path d="M8 4v16M8 9h12M8 14h12"/>',
  'quality': '<rect x="6" y="6" width="12" height="13" rx="6"/><path d="M8 9h8M12 10v9M6 13H3M21 13h-3M9 4l1 2M15 4l-1 2"/>',
  'search': '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  'settings': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3A1.7 1.7 0 0 0 14 21v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14h-.2v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9A1.7 1.7 0 0 0 21 10h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>',
  'shield': '<path d="M12 3 4.5 6v5c0 4.7 3.2 8.2 7.5 10 4.3-1.8 7.5-5.3 7.5-10V6L12 3Z"/><path d="M9.5 12 11 13.5l3.5-3.5"/>',
  'sign-out': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
  'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  'moon': '<path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"/>',
  'sparkles': '<path d="M12 3 9.8 9.8 3 12l6.8 2.2L12 21l2.2-6.8L21 12l-6.8-2.2L12 3Z"/>',
  /* Stop / interrupt a run: the one filled glyph a media control has always used. */
  'stop': '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  'target': '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><path d="m15.2 8.8 4-4M16.8 4.8h2.4v2.4"/>',
  'template': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
  'tools': '<path d="M14 6l4 4M4 20l9.5-9.5M12 5q4-3 8 0l-3 3 1 2-2 2-6-5Z"/>',
  /* Back and forward through the canvas's own history: one arc and its mirror, so the pair reads as one control. */
  'undo': '<path d="M9 5 4 10l5 5M4 10h10q6 0 6 6v2"/>',
  'redo': '<path d="m15 5 5 5-5 5M20 10H10q-6 0-6 6v2"/>',
  'trash': '<path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/>',
  'video': '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
  'volume': '<path d="M5 10v4h4l5 4V6L9 10H5Z"/><path d="M17 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
  'warning': '<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5M12 18h.01"/>',
  'workflow': '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 4 4v5.5M15 13l3 3 3-3M15.5 18H10a4 4 0 0 1-4-4V8.5"/>',
  'workspace': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 9v11"/>',
  // Brand-catalogue glyphs the agent catalogue draws (formerly the per-feature lucide module).
  'hash': '<line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/>',
  'users': '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  'globe': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3q-8 9 0 18 8-9 0-18"/>',
  'bot': '<rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/>',
  'zap': '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  'message-circle': '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  'sticky-note': '<path d="M15 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V9z"/><polyline points="15 3 15 9 21 9"/>',
  'check-square': '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  'list-todo': '<rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
  'pen-tool': '<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/>',
  'bed': '<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
  'monitor-smartphone': '<path d="M18 8V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8"/><path d="M10 19v-3"/><path d="M7 19h6"/><rect x="14" y="11" width="8" height="11" rx="1"/>',
  'webhook': '<path d="M18 16.98h-5.99c-1.1 0-1.95.94-2.48 1.9A4 4 0 0 1 2 17c.01-.7.2-1.4.57-2"/><path d="m6 17 3.13-5.78c.53-.97.1-2.18-.5-3.1A4 4 0 1 1 13 4.04"/><path d="m11 12 5.95 9.14a4 4 0 1 1-3.81 1.68"/>',
  'cloud-sun': '<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.947 12.65a4 4 0 0 0-5.925-4.128"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
  'shopping-cart': '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
  'printer': '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  'utensils-crossed': '<path d="m16 2-2.3 2.3a3 3 0 0 0 0 4.2l1.8 1.8a3 3 0 0 0 4.2 0L22 8"/><path d="M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6L7.5 13.5"/><path d="m18 18 6-6"/><path d="m21.6 14.6-6-6"/>',
  // The stage and the canvas's verbs.
  /** Step into a place: an arrow through a doorway. */
  'enter': '<path d="M10 4h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7"/><path d="M4 12h11M11 8l4 4-4 4"/>',
  /** Follow somebody: a crosshair held on one point. */
  'follow': '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>',
  /** Review: a comment thread with a verdict in it. */
  'review': '<path d="M3 5h18v11H12l-4 4v-4H3V5Z"/><path d="m8.5 10.5 2.2 2.2 4.3-4.4"/>',
  /** Who changed this: a person beside the lines they touched. */
  'who-changed': '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20a5.5 5.5 0 0 1 11 0M16 6h5M16 10h5M16 14h3"/>',
  /** Orient: the compass the stage draws to say which way is up. */
  'compass': '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',
  /** Help: a question mark in a ring. */
  'help': '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17h.01"/>',
  /** Move: four arrows out from a point. */
  'move': '<path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  /** Rotate: an orbit with its arrowhead. */
  'rotate': '<path d="M4 12a8 4 0 0 0 16 0 8 4 0 0 0-16 0"/><path d="m17 17.2 3-.7.9 3"/>',
  /** Hidden: the eye, struck through. */
  'eye-off': '<path d="M9.9 5.8A8.6 8.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6.2 7.6A15.6 15.6 0 0 0 2.5 12S6 18.5 12 18.5a8.7 8.7 0 0 0 4-1"/><path d="M4 4l16 16"/>',
  // The questions a code map answers, and the ways it can be drawn.
  /** Missing: a thing that is not there yet, and the plus that adds it. */
  'missing': '<circle cx="12" cy="12" r="9" stroke-dasharray="3 3"/><path d="M12 8.5v7M8.5 12h7"/>',
  /** Where a path goes. */
  'route': '<circle cx="5.5" cy="18.5" r="2"/><path d="M7.5 18.5h5.2a3.4 3.4 0 0 0 0-6.8h-1.4a3.4 3.4 0 0 1 0-6.8H19.5M16.5 2l3 3-3 3"/>',
  'untested': '<rect x="4" y="4" width="16" height="16" stroke-dasharray="3.3 2.7"/>',
  /** The same shape found in two places. */
  'patterns': '<rect x="3.5" y="3.5" width="7" height="7"/><rect x="13.5" y="13.5" width="7" height="7"/><path d="M10.5 7H17v6.5M13.5 17H7v-6.5"/>',
  'callers': '<path d="M3 6h6l4.5 6M3 18h6l4.5-6M13.5 12H21M18 9l3 3-3 3"/>',
  'unused': '<circle cx="12" cy="12" r="8.5"/><path d="M6.2 17.8 17.8 6.2"/>',
  /** Two offset sheets: an isometric map. */
  'sheets': '<rect x="3.5" y="8.5" width="12" height="12" rx="1.5"/><rect x="8.5" y="3.5" width="12" height="12" rx="1.5"/>',
  'graph-nodes': '<path d="m8.6 7.4 6.8 1.8M7 9.3l2.6 6.3M16.4 12l-4.1 4"/><circle cx="6" cy="6.8" r="2.6"/><circle cx="18" cy="9.8" r="2.6"/><circle cx="10.5" cy="18" r="2.6"/>',
  /** A centre and its three spokes. */
  'mind-map': '<path d="M12 9.8V6.3M14 13.2l3.5 2.4M10 13.2l-3.5 2.4"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><circle cx="12" cy="4.5" r="1.8"/><circle cx="19.2" cy="16.8" r="1.8"/><circle cx="4.8" cy="16.8" r="1.8"/>',
  'swatch': '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" stroke="none"/>',
  'steps': '<path d="M3.5 20H8v-4.5h4.5V11H17V6.5h3.5"/>',
  /** Two lifelines, a call and its return. */
  'sequence': '<path d="M6 3.5v17M18 3.5v17M6 9h10.5M14 6.5 16.5 9 14 11.5M18 15H7.5M10 12.5 7.5 15l2.5 2.5"/>',
  /** A sheet standing over its ground line, and the same sheet from above. */
  'tilted-sheet': '<path d="M5 9.8 12 4.5l7 5.3-7 5.2-7-5.2Z"/><path d="m5 14.3 7 5.2 7-5.2"/>',
  'flat-sheet': '<rect x="3.5" y="6.5" width="17" height="11" rx="1.5"/><path d="M3.5 12h17"/>',
  'braces': '<path d="M9 4C7 4 6 5 6 7v2.3C6 10.7 5.2 12 3.8 12 5.2 12 6 13.3 6 14.7V17c0 2 1 3 3 3M15 4c2 0 3 1 3 3v2.3c0 1.4.8 2.7 2.2 2.7-1.4 0-2.2 1.3-2.2 2.7V17c0 2-1 3-3 3"/>',
  /** A surface with its side panel. */
  'side-panel': '<rect x="3" y="4.5" width="18" height="15" rx="1.5"/><path d="M15 4.5v15"/>',
  /** Lines added and lines taken away. */
  'diff': '<path d="M8 4v10M3 9h10M12 18.5h9"/>',
  /** Walk about: a person mid-stride. */
  'walk': '<circle cx="13" cy="4" r="2"/><path d="M9 20l3-7 3 3v4M8 11l4-3 3 2 3 1"/>',
  /** Design a room: a desk and the screen on it. */
  'design-desk': '<path d="M4 20h16M6 16V9h12v7M9 9V6h6v3"/>',
  // Writing: what a document's toolbar does to the text.
  'bold': '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7V5ZM7 12h7a3.5 3.5 0 0 1 0 7H7v-7Z"/>',
  'italic': '<path d="M10 5h8M6 19h8M14 5l-4 14"/>',
  'underline': '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  'strikethrough': '<path d="M4 12h16M16.5 7.5C16 5.8 14.3 5 12 5c-2.6 0-4.3 1.2-4.3 3 0 1 .5 1.8 1.6 2.4M7.5 16.2c.5 1.8 2.2 2.8 4.5 2.8 2.7 0 4.5-1.2 4.5-3.2 0-.6-.2-1.1-.5-1.6"/>',
  'align-left': '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  'align-center': '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  'align-right': '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  'align-justify': '<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>',
  'list-bullet': '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  'list-number': '<path d="M10 6h10M10 12h10M10 18h10M4 4.5l1.3-.7V9M3.8 15.2c.3-.8 2.6-.9 2.6.5 0 1-1.6 1.8-2.6 3.3h2.7"/>',
  'outdent': '<path d="M4 5h16M11 10h9M11 14h9M4 19h16M7 9.5 4 12l3 2.5"/>',
  'indent': '<path d="M4 5h16M11 10h9M11 14h9M4 19h16M4 9.5 7 12l-3 2.5"/>',
  'table': '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M3.5 10h17M9.2 5v14M14.8 5v14"/>',
  /** A line across the page, between two blocks of text. */
  'horizontal-rule': '<path d="M3 12h18M8 6h8M8 18h8"/>',
  /** The letter, struck out: its formatting goes, its text stays. */
  'clear-format': '<path d="M7 5h12M13 5l-1.2 4M10.4 14 9 19M4 4l16 16"/>',
  /** One more row under, and one more column beside, what is there. */
  'add-row': '<rect x="3.5" y="4" width="17" height="8" rx="1.5"/><path d="M12 15.5v5M9.5 18h5"/>',
  'add-column': '<rect x="4" y="3.5" width="8" height="17" rx="1.5"/><path d="M18 9.5v5M15.5 12h5"/>',
  'arrow-down': '<path d="M12 5v14M5 12l7 7 7-7"/>',
  /** A quarter turn, and a mirror across the dashed axis. */
  'rotate-left': '<path d="M4 4v5h5M4.6 9A8.5 8.5 0 1 1 3.5 13"/>',
  'rotate-right': '<path d="M20 4v5h-5M19.4 9A8.5 8.5 0 1 0 20.5 13"/>',
  'flip-horizontal': '<path d="M12 3v3M12 10.5v3M12 18v3M9 6.5 3 17.5h6ZM15 6.5l6 11h-6Z"/>',
  'flip-vertical': '<path d="M3 12h3M10.5 12h3M18 12h3M6.5 9 17.5 3v6ZM6.5 15l11 6v-6Z"/>',
  /** What a drawing tool leaves on the page (the pen itself is `pen-tool`). */
  'highlighter': '<path d="M9.5 13.5 17 4l4 3.5-8 9ZM9.5 13.5 8 17l1.5 1.5 3.5-2M3 21h9"/>',
  'line': '<path d="M5 19 19 5"/>',
  'rectangle': '<rect x="3.5" y="6" width="17" height="12" rx="1"/>',
  'ellipse': '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  'text': '<path d="M5 7V4.5h14V7M12 4.5v15M9 19.5h6"/>',
  'eraser': '<path d="m8 20-4.5-4.5a1.5 1.5 0 0 1 0-2L13 4l7 7-9 9ZM8.5 8.5l7 7M8 20h13"/>',
} as const satisfies Readonly<Record<string, string>>;
