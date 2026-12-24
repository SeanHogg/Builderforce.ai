import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { artifactDigest, artifactDigestInput } from './artifactDigest';
import type { Sha256 } from './digest';

const sha256: Sha256 = async (bytes) => new Uint8Array(createHash('sha256').update(bytes).digest());
const hexOf = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

describe('artifactDigestInput', () => {
  it('one path/sha256/bytes line per file, sorted, independent of manifest order', () => {
    const a = { path: 'b.bin', sha256: 'bb', bytes: 2 };
    const b = { path: 'a.bin', sha256: 'aa', bytes: 1 };
    expect(artifactDigestInput({ files: [a, b] } as never)).toBe('a.bin\taa\t1\nb.bin\tbb\t2');
    expect(artifactDigestInput({ files: [b, a] } as never)).toBe(artifactDigestInput({ files: [a, b] } as never));
  });

  it('a backfilled file with no digest or size still pins its path', () => {
    expect(artifactDigestInput({ files: [{ path: 'm.gguf' }] } as never)).toBe('m.gguf\t\t0');
  });
});

describe('artifactDigest', () => {
  it('regression: is the hex sha256 of the canonical input (unchanged from the api copy it replaces)', async () => {
    const manifest = { files: [{ path: 'model.evermind', sha256: 'ab'.repeat(32), bytes: 10 }, { path: 'tokenizer.json', sha256: 'cd'.repeat(32), bytes: 5 }] } as never;
    expect(await artifactDigest(manifest, sha256)).toBe(hexOf(artifactDigestInput(manifest)));
    expect(await artifactDigest(manifest, sha256)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes when any file byte count or digest changes', async () => {
    const base = await artifactDigest({ files: [{ path: 'm', sha256: 'aa', bytes: 1 }] } as never, sha256);
    expect(await artifactDigest({ files: [{ path: 'm', sha256: 'aa', bytes: 2 }] } as never, sha256)).not.toBe(base);
    expect(await artifactDigest({ files: [{ path: 'm', sha256: 'ab', bytes: 1 }] } as never, sha256)).not.toBe(base);
  });
});
