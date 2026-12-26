import { afterEach, expect, it, vi } from "vitest";
import { defaultRuntime } from "../runtime.js";
import { promptCustomApiConfig } from "./onboard-custom.js";

vi.mock("./model-picker.js", () => ({
  applyPrimaryModel: vi.fn((cfg) => cfg),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("regression: endpoint detection sends each API style its own path, auth header and token cap", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 404 })
    .mockResolvedValueOnce({ ok: true, status: 200 });
  vi.stubGlobal("fetch", fetchMock);
  const answers = ["https://example.com/v1", "test-key", "model-x", "custom", ""];
  const prompter = {
    text: vi.fn(async () => answers.shift() ?? ""),
    select: vi.fn(async () => "unknown"),
    confirm: vi.fn(),
    note: vi.fn(),
    progress: vi.fn(() => ({ update: vi.fn(), stop: vi.fn() })),
  };

  await promptCustomApiConfig({
    prompter: prompter as unknown as Parameters<typeof promptCustomApiConfig>[0]["prompter"],
    runtime: { ...defaultRuntime, log: vi.fn() },
    config: {},
  });

  const requests = fetchMock.mock.calls.map(([url, init]) => ({
    url: String(url),
    headers: (init as RequestInit).headers,
    body: JSON.parse(String((init as RequestInit).body)),
  }));
  const messages = [{ role: "user", content: "Hi" }];
  expect(requests).toEqual([
    {
      url: "https://example.com/v1/chat/completions",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-key" },
      body: { model: "model-x", max_tokens: 5, messages },
    },
    {
      url: "https://example.com/v1/messages",
      headers: {
        "Content-Type": "application/json",
        "anthropic-version": "2023-06-01",
        "x-api-key": "test-key",
      },
      body: { model: "model-x", max_tokens: 16, messages },
    },
  ]);
});
