/** Styles for the scoped workforce controls in the launcher and the Agent World. */
export const WORKFORCE_CONTROL_CSS = `
.bfw {
  --bfw-bg: var(--bf-surface-2);
  --bfw-surface: var(--bf-surface);
  --bfw-text: var(--bf-text);
  --bfw-muted: var(--bf-text-muted);
  --bfw-border: var(--bf-border);
  --bfw-accent: var(--bf-accent);
  --bfw-accent-text: var(--bf-on-accent);
  --bfw-ok: var(--bf-success);
  --bfw-warn: var(--bf-warning);
  --bfw-error: var(--bf-danger);
  --bfw-radius: var(--bf-radius, 8px);
  --bfw-gap: var(--bf-gap, 12px);
  --bfw-tap: var(--bf-tap, 36px);
  --bfw-idle: var(--bfw-muted);
  --bfw-thinking: var(--bfw-accent);
  --bfw-executing: var(--bfw-ok);
  --bfw-waiting: var(--bfw-warn);
  --bfw-failed: var(--bfw-error);
  --bfw-recovering: var(--stage-recovering);
  display: grid;
  gap: var(--bfw-gap);
  color: var(--bfw-text);
  font-family: var(--bf-font-sans, system-ui, sans-serif);
  font-size: 14px;
  position: relative;
}
.bfw[hidden] { display: none; }
.bfw > .bfw-button { justify-self: start; }
.bfw-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.bfw-title { font-size: 1.1rem; margin: 0; }
.bfw-badge { border: 1px solid var(--bfw-border); border-radius: 999px; padding: 2px 10px; font-size: 12px; }
.bfw-autonomy-supervised { border-color: var(--bfw-warn); }
.bfw-autonomy-advisory { border-color: var(--bfw-accent); }
.bfw-autonomy-autonomous { border-color: var(--bfw-ok); }
.bfw-status, .bfw-spend { color: var(--bfw-muted); font-variant-numeric: tabular-nums; }
.bfw-spend { margin-inline-start: auto; }
.bfw-notices:empty { display: none; }
.bfw-notice { margin: 0; padding: 8px 12px; border-radius: var(--bfw-radius); border: 1px solid var(--bfw-border); background: var(--bfw-surface); }
.bfw-notice-fixture { border-color: var(--bfw-accent); }
.bfw-notice-warn { border-color: var(--bfw-warn); }
.bfw-main { display: grid; gap: var(--bfw-gap); min-width: 0; }
.bfw-lower { display: grid; gap: var(--bfw-gap); min-width: 0; }
@media (max-width: 760px) { .bfw-main, .bfw-lower { grid-template-columns: 1fr; } }
.bfw-panel { background: var(--bfw-surface); border: 1px solid var(--bfw-border); border-radius: var(--bfw-radius); }
.bfw-panel { padding: 10px 12px; min-width: 0; overflow-x: auto; }
.bfw-heading { margin: 0 0 8px; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--bfw-muted); }
.bfw-empty { color: var(--bfw-muted); list-style: none; }
.bfw [hidden] { display: none !important; }
.bfw-sr-only, .bfw-button:not(:hover, :focus-visible) > .bfw-button-label { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.bfw-hint { margin: 0; color: var(--bfw-muted); font-size: 12px; }
.bfw-grants { display: grid; gap: 8px; border-color: var(--bfw-warn); }
.bfw-grants h3, .bfw-grants h4, .bfw-grants p, .bfw-grants ul { margin: 0; }
.bfw-grants ul { padding: 0; list-style: none; display: grid; gap: 6px; }
.bfw-grants caption { text-align: start; }
.bfw-grant-action { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
.bfw-grant-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.bfw-grant-declined { color: var(--bfw-error); font-weight: 600; }
.bfw-link:focus-visible, .bfw-row:focus-within { outline: 2px solid var(--bfw-accent); outline-offset: 2px; }
.bfw-state-idle { --bfw-state: var(--bfw-idle); }
.bfw-state-thinking { --bfw-state: var(--bfw-thinking); }
.bfw-state-executing { --bfw-state: var(--bfw-executing); }
.bfw-state-waiting { --bfw-state: var(--bfw-waiting); }
.bfw-state-failed { --bfw-state: var(--bfw-failed); }
.bfw-state-recovering { --bfw-state: var(--bfw-recovering); }
@media (prefers-reduced-motion: reduce) {
  .bfw, .bfw *, .bfw *::before, .bfw *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}
.bfw-approvals, .bfw-feed, .bfw-sources { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
.bfw-feed { max-height: 260px; overflow: auto; }
.bfw-approval { border: 1px solid var(--bfw-warn); border-radius: var(--bfw-radius); padding: 8px; }
.bfw-approval p { margin: 0 0 6px; overflow-wrap: anywhere; }
.bfw-approval-summary { color: var(--bfw-muted); font-family: var(--bf-font-mono, monospace); font-size: 12px; }
.bfw-approval-actions { display: flex; gap: 8px; }
.bfw-icon { flex: none; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.bfw-button { position: relative; display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; min-width: var(--bfw-tap); min-height: var(--bfw-tap); padding: 0 8px; white-space: nowrap; border-radius: var(--bfw-radius); border: 1px solid var(--bfw-border); background: var(--bfw-surface); color: var(--bfw-text); font: inherit; cursor: pointer; }
.bfw-approve, .bfw-primary { background: var(--bfw-accent); border-color: var(--bfw-accent); color: var(--bfw-accent-text); }
.bfw-button:focus-visible, .bfw-link:focus-visible, .bfw-input:focus-visible { outline: 2px solid var(--bfw-accent); outline-offset: 2px; }
.bfw-feed-item { display: flex; gap: 8px; overflow-wrap: anywhere; }
.bfw-time { color: var(--bfw-muted); font-variant-numeric: tabular-nums; flex: none; }
.bfw-table { width: 100%; border-collapse: collapse; }
.bfw-table th, .bfw-table td { text-align: start; padding: 6px 8px; border-bottom: 1px solid var(--bfw-border); vertical-align: top; }
.bfw-table thead th { color: var(--bfw-muted); font-weight: 600; font-size: 12px; }
.bfw-num { text-align: end; font-variant-numeric: tabular-nums; }
.bfw-task { max-width: 28ch; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bfw-row.bfw-selected { background: color-mix(in srgb, var(--bfw-accent) 10%, transparent); }
.bfw-link { background: none; border: 0; padding: 0; color: var(--bfw-accent); font: inherit; font-weight: 600; cursor: pointer; }
.bfw-pill { display: inline-block; border-radius: 999px; padding: 1px 8px; font-size: 12px; border: 1px solid var(--bfw-state, var(--bfw-border)); }
.bfw-fixture { border-color: var(--bfw-accent); color: var(--bfw-accent); }
.bfw-source { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
.bfw-source-id { font-weight: 600; }
.bfw-source-count, .bfw-tallies { color: var(--bfw-muted); }
.bfw-source-error { color: var(--bfw-error); flex-basis: 100%; }
.bfw-tallies { margin: 8px 0 0; }
.bfw-inspector { background: var(--bfw-surface); border: 1px solid var(--bfw-border); border-radius: var(--bfw-radius); padding: 12px; }
.bfw-inspector[hidden] { display: none; }
.bfw-inspector-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.bfw-inspector-title { margin: 0; }
.bfw-inspector-facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 12px 0; }
.bfw-inspector-facts dt { color: var(--bfw-muted); }
.bfw-inspector-facts dd { margin: 0; overflow-wrap: anywhere; }
.bfw-assign { display: flex; gap: 8px; }
.bfw-input { flex: 1; min-width: 0; min-height: var(--bfw-tap); padding: 0 8px; border-radius: var(--bfw-radius); border: 1px solid var(--bfw-border); background: var(--bfw-bg); color: var(--bfw-text); font: inherit; }
/* A touch screen has no hover, so an action says what it does before the tap. Rows and long words wrap: nothing overflows. */
@media (hover: none) {
  .bfw-button { flex: 0 1 auto; max-width: 100%; padding: 4px 8px; white-space: normal; }
  .bfw-button:not(:hover, :focus-visible) > .bfw-button-label { position: static; width: auto; height: auto; margin: 0; overflow: visible; clip-path: none; white-space: normal; }
  .bfw-button-label { min-width: 0; overflow-wrap: anywhere; }
  .bfw-approval-actions, .bfw-assign { flex-wrap: wrap; }
  .bfw-input { flex-basis: 10rem; }
}
`;

const adoptedRoots = new WeakSet<Document | ShadowRoot>();

/** Adopt the stylesheet into a document or shadow root that allows constructed sheets; false where it cannot. */
export function adoptWorkforceControlStyles(target: Document | ShadowRoot): boolean {
  if (adoptedRoots.has(target)) return true;
  const view = "defaultView" in target ? target.defaultView : target.ownerDocument.defaultView;
  const Sheet = view?.CSSStyleSheet;
  if (!Sheet || !("adoptedStyleSheets" in target) || !("replaceSync" in Sheet.prototype)) return false;
  const sheet = new Sheet();
  sheet.replaceSync(WORKFORCE_CONTROL_CSS);
  target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet];
  adoptedRoots.add(target);
  return true;
}
