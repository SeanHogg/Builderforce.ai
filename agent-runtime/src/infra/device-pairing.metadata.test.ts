import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  approveDevicePairing,
  listDevicePairing,
  requestDevicePairing,
  updatePairedDeviceMetadata,
} from "./device-pairing.js";

let baseDir = "";

beforeEach(async () => {
  baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "builderforce-device-metadata-"));
});

afterEach(async () => {
  await fs.rm(baseDir, { recursive: true, force: true });
});

describe("updatePairedDeviceMetadata", () => {
  it("regression: a padded device id updates the paired record instead of adding a second one", async () => {
    const { request } = await requestDevicePairing(
      { deviceId: "device-1", publicKey: "key-1", role: "operator" },
      baseDir,
    );
    await approveDevicePairing(request.requestId, baseDir);

    await updatePairedDeviceMetadata(" device-1 ", { displayName: "Laptop" }, baseDir);

    const { paired } = await listDevicePairing(baseDir);
    expect(paired).toHaveLength(1);
    expect(paired[0]).toMatchObject({ deviceId: "device-1", displayName: "Laptop" });
  });
});
