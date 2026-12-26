import { describe, expect, it } from "vitest";
import { getMinimalServicePathParts } from "./service-env.js";

const env = {
  PNPM_HOME: "/opt/pnpm",
  NPM_CONFIG_PREFIX: "/opt/npm",
  BUN_INSTALL: "/opt/bun",
  VOLTA_HOME: "/opt/volta",
  ASDF_DATA_DIR: "/opt/asdf",
  NVM_DIR: "/opt/nvm",
  FNM_DIR: "/opt/fnm",
};
const common = [
  "/h/.local/bin",
  "/h/.npm-global/bin",
  "/h/bin",
  "/h/.volta/bin",
  "/h/.asdf/shims",
  "/h/.bun/bin",
];
const envRoots = [
  "/opt/pnpm",
  "/opt/npm/bin",
  "/opt/bun/bin",
  "/opt/volta/bin",
  "/opt/asdf/shims",
];

describe("regression: service PATH order per platform", () => {
  it("macOS uses NVM_DIR itself and fnm's default alias", () => {
    expect(getMinimalServicePathParts({ platform: "darwin", home: "/h", env })).toEqual([
      ...envRoots,
      "/opt/nvm",
      "/opt/fnm/aliases/default/bin",
      ...common,
      "/h/Library/Application Support/fnm/aliases/default/bin",
      "/h/.fnm/aliases/default/bin",
      "/h/Library/pnpm",
      "/h/.local/share/pnpm",
      "/opt/homebrew/bin",
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
    ]);
  });

  it("Linux uses the current/bin symlinks", () => {
    expect(getMinimalServicePathParts({ platform: "linux", home: "/h", env })).toEqual([
      ...envRoots,
      "/opt/nvm/current/bin",
      "/opt/fnm/current/bin",
      ...common,
      "/h/.nvm/current/bin",
      "/h/.fnm/current/bin",
      "/h/.local/share/pnpm",
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
    ]);
  });

  it("other platforms get no user directories", () => {
    expect(getMinimalServicePathParts({ platform: "freebsd", home: "/h", env })).toEqual([]);
  });
});
