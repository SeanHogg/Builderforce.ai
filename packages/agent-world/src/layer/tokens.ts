/**
 * Design-system names the AgentLayer and AskCard paint with. Token names only: a host that
 * resolves `--bf-*` and `--stage-*` supplies the colour. No hex, no raw rgb.
 */

/** Class contract from the one design system (`agent-world.md` §4.9). */
export const LAYER_CLASS = {
  button: "ds-btn",
  chip: "ds-chip",
  plate: "ds-plate",
  card: "ds-card",
  tip: "ds-tip",
} as const;

/** CSS variables. Values are `var(--…)` so a stylesheet never hard-codes a colour here. */
export const LAYER_TOKEN = {
  surface: "var(--bf-surface-2)",
  text: "var(--bf-text)",
  muted: "var(--bf-text-muted)",
  onAccent: "var(--bf-on-accent)",
  success: "var(--bf-success)",
  warning: "var(--bf-warning)",
  danger: "var(--bf-danger)",
  focus: "var(--stage-focus)",
} as const;

export type LayerTokenName = keyof typeof LAYER_TOKEN;
