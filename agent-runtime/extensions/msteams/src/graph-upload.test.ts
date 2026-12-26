import { describe, expect, it, vi } from "vitest";
import { createSharingLink, uploadAndShareSharePoint, uploadToDrive } from "./graph-upload.js";

const tokenProvider = { getAccessToken: async () => "token" };

function fakeFetch(...responses: Response[]) {
  const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => responses.shift()!);
  return { calls: fetchFn.mock.calls, fetchFn: fetchFn as unknown as typeof fetch };
}

describe("createSharingLink", () => {
  const link = () => Response.json({ link: { webUrl: "https://share" } });
  const base = { itemId: "i1", tokenProvider };

  it("regression: shares a OneDrive file with the organization or anonymously", async () => {
    const { calls, fetchFn } = fakeFetch(link(), link());
    await expect(createSharingLink({ ...base, fetchFn })).resolves.toEqual({
      webUrl: "https://share",
    });
    await createSharingLink({ ...base, scope: "anonymous", fetchFn });

    expect(calls[0][0]).toBe("https://graph.microsoft.com/v1.0/me/drive/items/i1/createLink");
    expect(calls[0][1]).toMatchObject({
      method: "POST",
      headers: { Authorization: "Bearer token", "Content-Type": "application/json" },
      body: '{"type":"view","scope":"organization"}',
    });
    expect(calls[1][1]?.body).toBe('{"type":"view","scope":"anonymous"}');
  });

  it("regression: shares a site file with the organization through v1.0", async () => {
    const { calls, fetchFn } = fakeFetch(link());
    await createSharingLink({ ...base, siteId: "s1", recipientObjectIds: ["u1"], fetchFn });
    expect(calls[0][0]).toBe("https://graph.microsoft.com/v1.0/sites/s1/drive/items/i1/createLink");
    expect(calls[0][1]?.body).toBe('{"type":"view","scope":"organization"}');
  });

  it("regression: a group chat upload is shared with its members through beta", async () => {
    const { calls, fetchFn } = fakeFetch(
      Response.json({ id: "i1", webUrl: "https://x", name: "a.txt" }),
      Response.json({ value: [{ userId: "u1" }, { userId: "u2" }] }),
      link(),
    );
    await uploadAndShareSharePoint({
      buffer: Buffer.from("hi"),
      filename: "a.txt",
      tokenProvider,
      siteId: "s1",
      chatId: "c1",
      usePerUserSharing: true,
      fetchFn,
    });
    expect(calls[2][0]).toBe("https://graph.microsoft.com/beta/sites/s1/drive/items/i1/createLink");
    expect(calls[2][1]?.body).toBe(
      '{"type":"view","scope":"users","recipients":[{"objectId":"u1"},{"objectId":"u2"}]}',
    );
  });

  it("names the kind of link in errors", async () => {
    const denied = () => new Response("no", { status: 403, statusText: "Forbidden" });
    const { fetchFn } = fakeFetch(denied(), denied(), Response.json({}));
    await expect(createSharingLink({ ...base, fetchFn })).rejects.toThrow(
      "Create sharing link failed: 403 Forbidden - no",
    );
    await expect(createSharingLink({ ...base, siteId: "s1", fetchFn })).rejects.toThrow(
      "Create SharePoint sharing link failed: 403 Forbidden - no",
    );
    await expect(createSharingLink({ ...base, siteId: "s1", fetchFn })).rejects.toThrow(
      "Create SharePoint sharing link response missing webUrl",
    );
  });
});

function upload(response: Response, siteId?: string) {
  const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => response);
  const result = uploadToDrive({
    buffer: Buffer.from("hi"),
    filename: "a b.txt",
    tokenProvider,
    siteId,
    fetchFn: fetchFn as unknown as typeof fetch,
  });
  return { fetchFn, result };
}

describe("uploadToDrive", () => {
  const item = { id: "1", webUrl: "https://x", name: "a b.txt" };

  it("regression: uploads to the user's OneDrive without a site", async () => {
    const { fetchFn, result } = upload(Response.json(item));
    await expect(result).resolves.toEqual(item);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(
      "https://graph.microsoft.com/v1.0/me/drive/root:/BuilderForceAgentsShared/a%20b.txt:/content",
    );
    expect(init).toMatchObject({
      method: "PUT",
      headers: { Authorization: "Bearer token", "Content-Type": "application/octet-stream" },
    });
  });

  it("regression: uploads to the site's drive when a site is given", async () => {
    const { fetchFn, result } = upload(Response.json(item), "contoso,1,2");
    await result;
    expect(fetchFn.mock.calls[0][0]).toBe(
      "https://graph.microsoft.com/v1.0/sites/contoso,1,2/drive/root:/BuilderForceAgentsShared/a%20b.txt:/content",
    );
  });

  it("names the drive in errors", async () => {
    const denied = () => new Response("no", { status: 403, statusText: "Forbidden" });
    await expect(upload(denied()).result).rejects.toThrow(
      "OneDrive upload failed: 403 Forbidden - no",
    );
    await expect(upload(denied(), "s").result).rejects.toThrow(
      "SharePoint upload failed: 403 Forbidden - no",
    );
    await expect(upload(Response.json({ id: "1" }), "s").result).rejects.toThrow(
      "SharePoint upload response missing required fields",
    );
  });
});
