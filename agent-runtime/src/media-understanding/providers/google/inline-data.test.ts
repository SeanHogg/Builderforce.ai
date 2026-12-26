import { beforeEach, describe, expect, it, vi } from "vitest";

const fetchWithTimeoutGuarded = vi.hoisted(() => vi.fn());

vi.mock("../shared.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../shared.js")>()),
  fetchWithTimeoutGuarded,
}));

const { transcribeGeminiAudio } = await import("./audio.js");
const { describeGeminiVideo } = await import("./video.js");

const request = {
  buffer: Buffer.from("bytes"),
  fileName: "clip",
  apiKey: "key",
  timeoutMs: 1000,
};

function respondWith(body: unknown, status = 200) {
  fetchWithTimeoutGuarded.mockResolvedValue({
    response: new Response(JSON.stringify(body), { status }),
    release: async () => {},
  });
}

describe("Gemini media readers", () => {
  beforeEach(() => {
    fetchWithTimeoutGuarded.mockReset();
  });

  it.each([
    { read: transcribeGeminiAudio, prompt: "Transcribe the audio.", mime: "audio/wav" },
    { read: describeGeminiVideo, prompt: "Describe the video.", mime: "video/mp4" },
  ])("regression: keeps the $mime defaults", async ({ read, prompt, mime }) => {
    respondWith({ candidates: [{ content: { parts: [{ text: " ok " }] } }] });

    await expect(read(request)).resolves.toEqual({ text: "ok", model: "gemini-3-flash-preview" });

    const [url, init] = fetchWithTimeoutGuarded.mock.calls[0] ?? [];
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
    );
    const parts = JSON.parse(init.body).contents[0].parts;
    expect(parts[0].text).toBe(prompt);
    expect(parts[1].inline_data.mime_type).toBe(mime);
  });

  it.each([
    { read: transcribeGeminiAudio, label: "Audio transcription" },
    { read: describeGeminiVideo, label: "Video description" },
  ])("regression: keeps the $label error text", async ({ read, label }) => {
    respondWith({ candidates: [] });
    await expect(read(request)).rejects.toThrow(`${label} response missing text`);

    respondWith({}, 500);
    await expect(read(request)).rejects.toThrow(`${label} failed`);
  });
});
