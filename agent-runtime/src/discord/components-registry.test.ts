import { beforeEach, describe, expect, it } from "vitest";
import {
  clearDiscordComponentEntries,
  registerDiscordComponentEntries,
  resolveDiscordComponentEntry,
  resolveDiscordModalEntry,
} from "./components-registry.js";
import type { DiscordComponentEntry, DiscordModalEntry } from "./components.js";

const register = (expiresAt?: number) =>
  registerDiscordComponentEntries({
    entries: [{ id: "shared", kind: "button", label: "Go", expiresAt } as DiscordComponentEntry],
    modals: [{ id: "shared", title: "Form", fields: [], expiresAt } as DiscordModalEntry],
  });

describe.each([
  ["component", resolveDiscordComponentEntry],
  ["modal", resolveDiscordModalEntry],
])("regression: %s entry lookup", (_kind, resolveEntry) => {
  beforeEach(() => {
    clearDiscordComponentEntries();
  });

  it("consumes the entry by default and keeps it with consume: false", () => {
    register();
    expect(resolveEntry({ id: "shared", consume: false })?.id).toBe("shared");
    expect(resolveEntry({ id: "shared" })?.id).toBe("shared");
    expect(resolveEntry({ id: "shared" })).toBeNull();
  });

  it("drops an expired entry even with consume: false", () => {
    register(Date.now() - 1);
    expect(resolveEntry({ id: "shared", consume: false })).toBeNull();
  });
});

it("components and modals with the same id are separate", () => {
  clearDiscordComponentEntries();
  register();
  expect(resolveDiscordComponentEntry({ id: "shared" })).not.toBeNull();
  expect(resolveDiscordModalEntry({ id: "shared" })).not.toBeNull();
});
