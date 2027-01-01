import { ASSET_MAX_BYTES, ASSET_MAX_MODEL_BYTES } from "@builderforce/asset-limits";
import { expect, it, vi } from "vitest";

vi.mock("vscode", () => ({}));

import { uploadRefusal } from "./attachmentIngress";

it("regression: a 3D model is admitted up to its own ceiling, even when its type is unknown", () => {
  const model = { name: "chair.glb", mime: "application/octet-stream" };
  expect(uploadRefusal({ ...model, size: ASSET_MAX_MODEL_BYTES }, "hybrid")).toBeNull();
  expect(uploadRefusal({ ...model, size: ASSET_MAX_MODEL_BYTES + 1 }, "hybrid")).toEqual({ reason: "too-large", maxBytes: ASSET_MAX_MODEL_BYTES });
  expect(uploadRefusal({ name: "data.bin", mime: "application/octet-stream", size: ASSET_MAX_BYTES + 1 }, "hybrid")).toEqual({ reason: "too-large", maxBytes: ASSET_MAX_BYTES });
});
