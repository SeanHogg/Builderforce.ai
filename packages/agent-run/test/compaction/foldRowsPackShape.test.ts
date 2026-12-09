/**
 * `foldRows` takes rows in the run's shape OR in the packer's OpenAI shape (`tool_calls`, `tool_call_id`). A pack-shaped tool pair
 * must come back as the run's rows with its calls intact, never read as bare rows that lose them.
 */
import { describe, expect, it } from "vitest";
import type { RunMessage } from "../../src/index.js";
import { CLOUD_COMPACT_DEFAULTS, foldRows } from "../../src/policy/compaction/index.js";
import type { PackMessage } from "../../src/policy/compaction/pack.js";

const FITS = { ...CLOUD_COMPACT_DEFAULTS, maxTokens: 100_000 };

describe("foldRows with pack-shaped rows", () => {
  it("regression: a tool pair in the pack's shape keeps its tool_calls and tool_call_id as the run's toolCalls and toolCallId", async () => {
    const rows = [
      { role: "system", content: "sys" },
      { role: "user", content: "read the file" },
      { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "read_file", arguments: "{\"path\":\"a.ts\"}" } }] },
      { role: "tool", content: "file text", tool_call_id: "c1" },
      { role: "assistant", content: "done" },
    ] as unknown as PackMessage[];

    const { messages } = await foldRows(rows, FITS);

    expect(messages).toHaveLength(5);
    expect(messages[2]).toMatchObject({ role: "assistant", toolCalls: [{ id: "c1", name: "read_file", arguments: "{\"path\":\"a.ts\"}" }] });
    expect(messages[3]).toMatchObject({ role: "tool", content: "file text", toolCallId: "c1" });
  });

  it("rows already in the run's shape come back unchanged", async () => {
    const rows: RunMessage[] = [
      { role: "user", content: "go" },
      { role: "assistant", content: "", toolCalls: [{ id: "c2", name: "list_files", arguments: "{}" }] },
      { role: "tool", content: "[]", toolCallId: "c2" },
    ];

    const { messages } = await foldRows(rows, FITS);

    expect(messages[1]).toMatchObject({ toolCalls: [{ id: "c2", name: "list_files", arguments: "{}" }] });
    expect(messages[2]).toMatchObject({ toolCallId: "c2" });
  });
});
