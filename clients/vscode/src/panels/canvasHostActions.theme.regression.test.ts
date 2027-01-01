import { expect, it, vi } from "vitest";

const window = vi.hoisted(() => ({ activeColorTheme: { kind: 2 } }));
vi.mock("vscode", () => ({ window, ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 } }));
vi.mock("../gateway/gateway", () => ({ getWebBaseUrl: () => "https://web.test" }));

import { isLightTheme } from "./canvasHostActions";

it.each([["Light", 1, true], ["Dark", 2, false], ["HighContrast", 3, false], ["HighContrastLight", 4, true]] as const)(
  "regression: the World is told whether the editor's theme is light: %s", (_name, kind, light) => {
    window.activeColorTheme = { kind };
    expect(isLightTheme()).toBe(light);
  });
