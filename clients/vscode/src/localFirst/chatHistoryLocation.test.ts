import * as nodePath from "node:path";
import { describe, expect, it } from "vitest";
import { chatHistoryLocation } from "./chatHistoryLocation";
import { JOURNAL_FILE } from "./localFirstJournalIo";
import { PARTITIONS_DIR } from "./localFirstPartitionNames";
import { VSIX_PARTITIONS } from "./localFirstPartitionRegistry";

describe("chatHistoryLocation", () => {
  const dir = nodePath.join("storage", "builderforce.builderforce-ai");

  it("regression: chatHistoryPath names the v4 partitioned store when it is in use", () => {
    expect(VSIX_PARTITIONS.length).toBeGreaterThan(0);
    expect(chatHistoryLocation(dir)).toBe(nodePath.join(dir, PARTITIONS_DIR));
  });

  it("names the v3 journal for a store with no partitions", () => {
    expect(chatHistoryLocation(dir, [])).toBe(nodePath.join(dir, JOURNAL_FILE));
  });
});
