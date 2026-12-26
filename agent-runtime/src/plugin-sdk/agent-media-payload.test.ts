import { describe, expect, it } from "vitest";
import { buildAgentMediaPayload } from "./agent-media-payload.js";

const media = [{ path: "/a" }, { path: "/b.png", contentType: "image/png" }];

describe("buildAgentMediaPayload", () => {
  it("drops unknown media types by default", () => {
    const payload = buildAgentMediaPayload(media);
    expect(payload.MediaPaths).toEqual(["/a", "/b.png"]);
    expect(payload.MediaType).toBeUndefined();
    expect(payload.MediaTypes).toEqual(["image/png"]);
  });

  it("regression: alignMediaTypes keeps MediaTypes parallel to MediaPaths (MS Teams)", () => {
    expect(buildAgentMediaPayload(media, { alignMediaTypes: true }).MediaTypes).toEqual([
      "",
      "image/png",
    ]);
    expect(buildAgentMediaPayload([{ path: "/a" }], { alignMediaTypes: true }).MediaTypes).toEqual([
      "",
    ]);
  });

  it("leaves every field undefined without media", () => {
    for (const opts of [undefined, { alignMediaTypes: true }]) {
      const payload = buildAgentMediaPayload([], opts);
      expect(Object.values(payload).every((value) => value === undefined)).toBe(true);
    }
  });
});
