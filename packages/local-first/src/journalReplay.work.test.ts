import { describe, expect, it } from 'vitest';
import { encodeDeltaFrame } from './journalCodec.js';
import { scanJournalStateAsync } from './journalReplay.js';
import { newLocalRecord } from './store.js';

const journalOf = (frames: number): Uint8Array => {
  const parts = Array.from({ length: frames }, (_, f) => encodeDeltaFrame({
    ...(f === 0 ? { reset: true as const } : {}),
    records: [newLocalRecord({ id: `r${f}`, entityType: 'ticket', payload: { f }, deviceId: 'd' })],
  }));
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let at = 0;
  for (const part of parts) { bytes.set(part, at); at += part.byteLength; }
  return bytes;
};

describe('opening a journal does bounded work per frame', () => {
  it('regression: the decode steps once per frame to walk it and once to fold it — linear, never a re-scan per frame', async () => {
    for (const frames of [50, 200]) {
      let pauses = 0;
      const scan = await scanJournalStateAsync(journalOf(frames), async () => { pauses += 1; });
      expect(scan.frames).toBe(frames);
      expect(scan.state?.view().records).toHaveLength(frames);
      expect(pauses).toBe(2 * frames); // walk (crc each byte once) + fold (parse each frame once)
    }
  });
});
