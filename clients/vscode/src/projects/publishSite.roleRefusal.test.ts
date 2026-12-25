import { describe, expect, it, vi } from "vitest";

/**
 * "Publish failed: {0}" is filled from the error `publishSite` throws. A Viewer's refusal
 * (`403 role_required`, the project write gate) must fill it with the localized
 * "Requires Developer role", never the server's English sentence; any other failure still
 * carries the route's own message.
 */

const fetchAuthed = vi.hoisted(() => vi.fn());

vi.mock("vscode", () => ({
  l10n: { t: (m: string, ...args: unknown[]) => `l10n:${m}${args.length ? `|${args.join("|")}` : ""}` },
  FileType: { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 },
  Uri: { joinPath: (base: { path: string }, ...parts: string[]) => ({ path: [base.path, ...parts].join("/") }) },
}));
vi.mock("../bfApi", () => ({ fetchAuthed: (...a: unknown[]) => fetchAuthed(...a) }));

import * as vscode from "vscode";
import { publishSite } from "./publishSite";

const SERVER_TEXT = "Writing project files requires the developer role, or edit access to a canvas linked to this project";

describe("publishSite role refusal", () => {
  it("regression: a role refusal throws the localized role sentence, so Publish failed shows it", async () => {
    fetchAuthed.mockResolvedValue(new Response(JSON.stringify({
      error: SERVER_TEXT, code: "role_required", details: { requiredRole: "developer" },
    }), { status: 403 }));
    const error = await publishSite({} as never, 5, []).catch((e: unknown) => e) as Error;
    expect(error.message).toBe("l10n:Requires Developer role");
    expect(error.message).not.toContain(SERVER_TEXT);
    // What extension.ts shows: "Publish failed: {0}" with this message.
    expect(vscode.l10n.t("Publish failed: {0}", error.message)).toBe("l10n:Publish failed: {0}|l10n:Requires Developer role");
  });

  it("regression: a 403 without the role code keeps the route's own message", async () => {
    fetchAuthed.mockResolvedValue(new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 }));
    await expect(publishSite({} as never, 5, [])).rejects.toThrow("Forbidden");
  });
});
