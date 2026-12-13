import { describe, expect, it, vi } from "vitest";

// The default `authedFetch` is bfApi/transport, which imports the `vscode` module; every case injects its own.
vi.mock("../../bfApi/transport", () => ({ fetchAuthed: vi.fn() }));

import { vsixPlatformFetch } from "./platformFetch";

const secrets = {} as never;
const signal = new AbortController().signal;

describe("vsixPlatformFetch", () => {
  it("calls the API with the signed-in session and answers status and parsed JSON", async () => {
    const authed = vi.fn(async () => new Response(JSON.stringify({ id: "Tone" }), { status: 201 }));
    const answer = await vsixPlatformFetch(secrets, authed as never)({ path: "/api/workforce/memory", method: "POST", body: "{}" }, signal);
    expect(answer).toEqual({ status: 201, body: { id: "Tone" } });
    expect(authed).toHaveBeenCalledWith(secrets, "/api/workforce/memory", expect.objectContaining({ method: "POST", body: "{}", signal }));
  });

  it("regression: signed out is an error the page's adapter reports, never an empty answer", async () => {
    const authed = vi.fn(async () => undefined);
    await expect(vsixPlatformFetch(secrets, authed as never)({ path: "/api/workforce/memory" }, signal)).rejects.toThrow("Not signed in");
  });
});
