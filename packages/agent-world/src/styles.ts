/**
 * The Agent World's stylesheet, as text: a host serves it as a file of its own origin (the launcher page's CSP allows
 * `style-src 'self'` and nothing inline) or adopts it (`adoptWorldStyles`) where constructed sheets are allowed. It reads
 * the host's theme through `--bfw-*` variables, which default to the launcher's `--bf-*` and then to fixed colours, so
 * it fits the launcher, a VS Code webview or the web app without a second copy.
 */
export const WORLD_CSS = `
.bfw {
  --bfw-bg: var(--bf-surface-2, #f6f7f9);
  --bfw-surface: var(--bf-surface, #ffffff);
  --bfw-text: var(--bf-text, #1b1f24);
  --bfw-muted: var(--bf-text-muted, #5b6470);
  --bfw-border: var(--bf-border, #d8dde3);
  --bfw-accent: var(--bf-accent, #1f5fd6);
  --bfw-accent-text: var(--bf-on-accent, #ffffff);
  --bfw-ok: var(--bf-success, #1a7f37);
  --bfw-warn: var(--bf-warning, #9a6700);
  --bfw-error: var(--bf-danger, #c62828);
  --bfw-radius: var(--bf-radius, 8px);
  --bfw-gap: var(--bf-gap, 12px);
  --bfw-tap: var(--bf-tap, 36px);
  --bfw-floor: color-mix(in srgb, var(--bfw-surface) 82%, var(--bfw-accent) 18%);
  --bfw-wall: color-mix(in srgb, var(--bfw-surface) 70%, var(--bfw-muted) 30%);
  --bfw-desk: color-mix(in srgb, var(--bfw-surface) 55%, var(--stage-desk) 45%);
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
.bfw-main { display: grid; grid-template-columns: minmax(0, 2fr) minmax(240px, 1fr); gap: var(--bfw-gap); }
.bfw-lower { display: grid; grid-template-columns: minmax(0, 2fr) minmax(240px, 1fr); gap: var(--bfw-gap); }
@media (max-width: 760px) { .bfw-main, .bfw-lower { grid-template-columns: 1fr; } }
.bfw-office, .bfw-panel { background: var(--bfw-surface); border: 1px solid var(--bfw-border); border-radius: var(--bfw-radius); }
.bfw-office { min-height: 260px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.bfw-panel { padding: 10px 12px; min-width: 0; }
.bfw-brief { display: grid; gap: 14px; border-top: 3px solid var(--bfw-accent); }
.bfw-brief h3 { font-size: 1.45em; margin: 0; }
.bfw-brief label { display: grid; gap: 5px; font-weight: 600; }
.bfw-brief textarea { box-sizing: border-box; width: 100%; padding: 8px; resize: vertical; font-weight: 400; }
.bfw-duties summary { cursor: pointer; font-weight: 600; }
.bfw-duty-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr)); gap: 10px; margin-top: 10px; }
.bfw-brief button { justify-self: start; }
.bfw-brief-intro, .bfw-brief-feedback { margin: 0; }
.bfw-brief-feedback:empty { display: none; }
.bfw-side { display: grid; gap: var(--bfw-gap); grid-template-rows: auto minmax(0, 1fr); min-height: 0; }
.bfw-heading { margin: 0 0 8px; font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--bfw-muted); }
.bfw-empty { color: var(--bfw-muted); list-style: none; }
.bfw-svg { width: 100%; height: auto; max-height: 420px; }
.bfw-floor { fill: var(--bfw-floor); stroke: var(--bfw-border); }
.bfw-wall { fill: var(--bfw-wall); stroke: var(--bfw-border); }
.bfw-wall-side { filter: brightness(0.94); }
.bfw-room-label { fill: var(--bfw-muted); font-size: 12px; font-weight: 600; }
.bfw-desk-top { fill: var(--bfw-desk); }
.bfw-desk-left { fill: var(--bfw-desk); filter: brightness(0.8); }
.bfw-desk-right { fill: var(--bfw-desk); filter: brightness(0.65); }
.bfw-agent { cursor: pointer; outline: none; }
.bfw-shadow { fill: rgba(0, 0, 0, 0.18); }
.bfw-body, .bfw-head { fill: var(--bfw-state, var(--bfw-idle)); stroke: var(--bfw-surface); stroke-width: 1.5; }
.bfw-ring { fill: none; stroke: transparent; stroke-width: 2; }
.bfw-selected .bfw-ring { stroke: var(--bfw-text); }
.bfw-agent:focus-visible .bfw-ring { stroke: var(--bfw-accent); stroke-width: 3.5; }
.bfw-agent:focus-visible .bfw-shadow { stroke: var(--bfw-accent); stroke-width: 2; }
.bfw [hidden] { display: none !important; }
.bfw-sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; border: 0; }
.bfw-hint { margin: 0; color: var(--bfw-muted); font-size: 12px; }
.bfw-grants { display: grid; gap: 8px; border-color: var(--bfw-warn); }
.bfw-grants h3, .bfw-grants h4, .bfw-grants p, .bfw-grants ul { margin: 0; }
.bfw-grants ul { padding: 0; list-style: none; display: grid; gap: 6px; }
.bfw-grants caption { text-align: start; }
.bfw-grant-action { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
.bfw-grant-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.bfw-grant-declined { color: var(--bfw-error); font-weight: 600; }
.bfw-link:focus-visible, .bfw-row:focus-within { outline: 2px solid var(--bfw-accent); outline-offset: 2px; }
.bfw-name { fill: var(--bfw-text); font-size: 11px; font-weight: 600; }
.bfw-doing { fill: var(--bfw-muted); font-size: 10px; }
.bfw-alert circle { fill: var(--bfw-warn); }
.bfw-alert text { fill: var(--bfw-accent-text); font-size: 9px; font-weight: 700; }
.bfw-state-idle { --bfw-state: var(--bfw-idle); }
.bfw-state-thinking { --bfw-state: var(--bfw-thinking); }
.bfw-state-executing { --bfw-state: var(--bfw-executing); }
.bfw-state-waiting { --bfw-state: var(--bfw-waiting); }
.bfw-state-failed { --bfw-state: var(--bfw-failed); }
.bfw-state-recovering { --bfw-state: var(--bfw-recovering); }
.bfw-state-thinking .bfw-head, .bfw-state-executing .bfw-head { animation: bfw-bob 1.2s ease-in-out infinite; }
.bfw-message { fill: none; stroke: var(--bfw-accent); stroke-width: 2; stroke-dasharray: 6 6; opacity: 0.45; }
.bfw-message-new { opacity: 0.9; animation: bfw-flow 1s linear infinite; }
@keyframes bfw-bob { 50% { transform: translateY(-2px); } }
@keyframes bfw-flow { to { stroke-dashoffset: -12; } }
@media (prefers-reduced-motion: reduce) {
  .bfw-head, .bfw-message-new { animation: none !important; }
  .bfw, .bfw *, .bfw *::before, .bfw *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}
.bfw-approvals, .bfw-feed, .bfw-sources { margin: 0; padding: 0; list-style: none; display: grid; gap: 6px; }
.bfw-feed { max-height: 260px; overflow: auto; }
.bfw-approval { border: 1px solid var(--bfw-warn); border-radius: var(--bfw-radius); padding: 8px; }
.bfw-approval p { margin: 0 0 6px; overflow-wrap: anywhere; }
.bfw-approval-summary { color: var(--bfw-muted); font-family: var(--bf-font-mono, monospace); font-size: 12px; }
.bfw-approval-actions { display: flex; gap: 8px; }
.bfw-button { min-height: var(--bfw-tap); padding: 0 12px; border-radius: var(--bfw-radius); border: 1px solid var(--bfw-border); background: var(--bfw-surface); color: var(--bfw-text); font: inherit; cursor: pointer; }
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
.bfw-inspector { position: absolute; inset-block-start: 48px; inset-inline-end: 0; width: min(340px, 100%); background: var(--bfw-surface); border: 1px solid var(--bfw-border); border-radius: var(--bfw-radius); padding: 12px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18); z-index: 2; }
.bfw-inspector[hidden] { display: none; }
.bfw-inspector-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.bfw-inspector-title { margin: 0; }
.bfw-inspector-facts { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 12px 0; }
.bfw-inspector-facts dt { color: var(--bfw-muted); }
.bfw-inspector-facts dd { margin: 0; overflow-wrap: anywhere; }
.bfw-assign { display: flex; gap: 8px; }
.bfw-input { flex: 1; min-height: var(--bfw-tap); padding: 0 8px; border-radius: var(--bfw-radius); border: 1px solid var(--bfw-border); background: var(--bfw-bg); color: var(--bfw-text); font: inherit; }
`;

/** Adopt the stylesheet into a document or shadow root that allows constructed sheets; false where it cannot. */
export function adoptWorldStyles(target: Document | ShadowRoot): boolean {
  const view = "defaultView" in target ? target.defaultView : target.ownerDocument.defaultView;
  const Sheet = view?.CSSStyleSheet;
  if (!Sheet || !("adoptedStyleSheets" in target) || !("replaceSync" in Sheet.prototype)) return false;
  const sheet = new Sheet();
  sheet.replaceSync(WORLD_CSS);
  target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet];
  return true;
}
