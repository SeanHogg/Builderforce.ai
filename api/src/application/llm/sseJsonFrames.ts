/**
 * The ONE way the gateway reads JSON frames out of an SSE body it consumes.
 *
 * Every stream reader used to split its own lines (`indexOf('\n')`, `split('\n')`,
 * `indexOf('\n\n')`), each with a slightly different rule for a split `\r\n`, a comment line, a
 * BOM or a multi-line `data:`. This wraps the spec-following `createSseFrameParser` and
 * applies the same payload rule `parseSseDataLine` does: an empty payload, the `[DONE]`
 * sentinel and malformed JSON are skipped, never thrown.
 *
 * Readers that must re-emit the upstream BYTES unchanged (`streamDiagnostics`,
 * `toolNameSanitizer`) are not frame readers and stay line-based.
 */
import { createSseFrameParser, type SseFrame } from '@builderforce/agent-tools/a2a/sse';

/** One frame whose `data:` decoded to JSON, with the `event:` name it carried. */
export interface SseJsonFrame {
  event?: string;
  json: unknown;
}

/** The decoded JSON of a frame's data, or `undefined` when it is empty, `[DONE]` or not JSON. */
export function parseSseFrameJson(frame: SseFrame): unknown {
  const data = frame.data.trim();
  if (!data || data === '[DONE]') return undefined;
  try {
    return JSON.parse(data);
  } catch {
    return undefined;
  }
}

/** Push-style reader: feed decoded text, collect the JSON frames it completed. */
export interface SseJsonReader {
  push(text: string): SseJsonFrame[];
  /** End of stream: the final frame, if it was left without a blank line. */
  end(): SseJsonFrame[];
}

export function createSseJsonReader(): SseJsonReader {
  const parser = createSseFrameParser();
  const lift = (frames: SseFrame[]): SseJsonFrame[] => {
    const out: SseJsonFrame[] = [];
    for (const frame of frames) {
      const json = parseSseFrameJson(frame);
      if (json !== undefined) out.push({ ...(frame.event !== undefined ? { event: frame.event } : {}), json });
    }
    return out;
  };
  return { push: (text) => lift(parser.push(text)), end: () => lift(parser.end()) };
}
