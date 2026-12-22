import { WORLD_CHROME, WORLD_COMPACT_BREAKPOINT } from "./constants.js";
import type { WorldColorTokens, WorldPalette, WorldThemeName, WorldViewport, WorldViewportInput } from "./types.js";

export const WORLD_COLOR_TOKENS: Readonly<WorldColorTokens> = {
  background: "--stage-bg",
  ground: "--stage-ground",
  district: "--stage-district",
  envelope: "--stage-envelope",
  grid: "--stage-grid",
  border: "--stage-border",
  road: "--stage-road",
  plaza: "--stage-plaza",
  roomFloor: "--stage-room-floor",
  wall: "--stage-wall",
  fog: "--stage-fog",
  text: "--stage-text",
  muted: "--stage-muted",
  accent: "--stage-accent",
  success: "--bf-success",
  warning: "--bf-warning",
  danger: "--bf-danger",
  glass: "--stage-glass",
  focus: "--stage-focus",
  shadow: "--stage-shadow",
  control: "--bf-ctl-size",
};

/**
 * Dark or light, read from the world's resolved background colour (`rgb(r, g, b)` / `#rrggbb`) rather than a host
 * attribute: the VS Code webview maps its editor theme onto the tokens without `data-theme`. Unreadable ⇒ dark.
 */
export function worldThemeOf(background: string): WorldThemeName {
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(background.trim());
  const hex = /^#([0-9a-f]{6})$/i.exec(background.trim());
  const channels = rgb
    ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])]
    : hex
      ? [0, 2, 4].map((at) => parseInt(hex[1]!.slice(at, at + 2), 16))
      : null;
  if (!channels || channels.some((value) => !Number.isFinite(value))) return "dark";
  const [r, g, b] = channels.map((value) => value / 255) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? "light" : "dark";
}

export function worldPalette(theme: WorldThemeName): WorldPalette {
  return {
    theme,
    colors: WORLD_COLOR_TOKENS,
    hemisphereIntensity: theme === "dark" ? 1.45 : 1.3,
    sunIntensity: theme === "dark" ? 1.7 : 1.9,
  };
}

export function worldViewport(input: WorldViewportInput): WorldViewport {
  const width = Math.max(0, input.width);
  const height = Math.max(0, input.height);
  const compact = width <= WORLD_COMPACT_BREAKPOINT;
  return {
    width,
    height,
    stageWidth: Math.max(0, width - WORLD_CHROME.collapsedPanelWidth),
    stageHeight: Math.max(0, height - WORLD_CHROME.headerHeight - WORLD_CHROME.timelineHeight),
    compact,
    controlSize: compact ? WORLD_CHROME.compactControlSize : WORLD_CHROME.controlSize,
  };
}
