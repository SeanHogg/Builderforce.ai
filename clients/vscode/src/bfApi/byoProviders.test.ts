import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The connected-provider list never answers [] for a read that failed, so the Connections page
 * (`connectionsPlace.test.ts`) says what went wrong instead of showing every account as not connected.
 */
const stubs = vi.hoisted(() => ({ authed: vi.fn() }));

vi.mock("vscode", () => ({
  l10n: { t: (text: string, ...args: unknown[]) => text.replace(/\{(\d)\}/g, (_m, i: string) => String(args[Number(i)])) },
}));
vi.mock("./transport", () => ({ authed: stubs.authed }));
vi.mock("./workspace", () => ({ getCurrentWorkspace: async () => undefined }));

import { listByoProviders } from "./byoProviders";

const secrets = {} as never;

beforeEach(() => { vi.resetAllMocks(); });

describe("listByoProviders", () => {
  it("answers [] when the tenant has no providers", async () => {
    stubs.authed.mockResolvedValueOnce({ providers: [], details: [] });
    await expect(listByoProviders(secrets)).resolves.toEqual([]);
  });

  it("regression: a failed read reaches the caller as it was thrown, never []", async () => {
    const down = Object.assign(new Error("HTTP 503"), { status: 503 });
    stubs.authed.mockRejectedValueOnce(down);
    await expect(listByoProviders(secrets)).rejects.toBe(down);
  });

  it("regression: signed out, or an answer with no list, throws, never []", async () => {
    stubs.authed.mockResolvedValueOnce(undefined);
    await expect(listByoProviders(secrets)).rejects.toThrow("You're not signed in to BuilderForce.");
    stubs.authed.mockResolvedValueOnce({ providers: ["openai"] });
    await expect(listByoProviders(secrets)).rejects.toThrow("no provider list");
  });
});
