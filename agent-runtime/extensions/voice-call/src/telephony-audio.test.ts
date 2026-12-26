import { describe, expect, it } from "vitest";
import { chunkAudio, convertPcmToMulaw8k, pcmToMulaw } from "./telephony-audio.js";

function pcm(samples: number[]): Buffer {
  const buffer = Buffer.alloc(samples.length * 2);
  samples.forEach((sample, i) => buffer.writeInt16LE(sample, i * 2));
  return buffer;
}

describe("telephony audio", () => {
  it("encodes G.711 mu-law reference samples", () => {
    expect([...pcmToMulaw(pcm([0, 32767, -32768, 1000, -1000]))]).toEqual([
      0xff, 0x80, 0x00, 0xce, 0x4e,
    ]);
  });

  it("resamples 24kHz to 8kHz by keeping every third sample", () => {
    const every3rd = pcmToMulaw(pcm([100, 400, 700]));
    const source = pcm([100, 200, 300, 400, 500, 600, 700, 800, 900, 1000]);
    expect(convertPcmToMulaw8k(source, 24_000)).toEqual(every3rd);
  });

  it("chunks into 20ms frames with a short last frame", () => {
    expect([...chunkAudio(Buffer.alloc(350))].map((frame) => frame.length)).toEqual([160, 160, 30]);
    expect([...chunkAudio(Buffer.alloc(0))]).toEqual([]);
  });
});
