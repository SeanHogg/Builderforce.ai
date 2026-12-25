/**
 * Reads `general.architecture` from a GGUF header, so serving can refuse an architecture
 * bfi does not run (`loadableArchitectures.ts`) up front, with a typed reason, instead of after a
 * download. Only the first chunk is needed: the key is written first by every converter we
 * know of, but the reader walks the KV list until it finds it or runs out of bytes.
 */

const GGUF_MAGIC = 0x46554747; // "GGUF" read as a little-endian u32
const ARCH_KEY = 'general.architecture';
const STRING_TYPE = 8;
const ARRAY_TYPE = 9;
/** Byte width of each fixed-size GGUF value type (spec: ggml/docs/gguf.md). */
const FIXED_WIDTH: Record<number, number> = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 };

class Truncated extends Error {}

class Cursor {
  private offset = 0;
  private readonly view: DataView;
  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  private need(n: number): void {
    if (this.offset + n > this.bytes.length) throw new Truncated();
  }
  u32(): number {
    this.need(4);
    const value = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return value;
  }
  u64(): number {
    this.need(8);
    const value = this.view.getBigUint64(this.offset, true);
    this.offset += 8;
    if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Truncated();
    return Number(value);
  }
  skip(n: number): void {
    this.need(n);
    this.offset += n;
  }
  string(): string {
    const length = this.u64();
    this.need(length);
    const text = new TextDecoder().decode(this.bytes.subarray(this.offset, this.offset + length));
    this.offset += length;
    return text;
  }
}

function skipValue(cursor: Cursor, type: number): void {
  if (type === STRING_TYPE) {
    cursor.skip(cursor.u64());
    return;
  }
  if (type === ARRAY_TYPE) {
    const elementType = cursor.u32();
    const count = cursor.u64();
    const width = FIXED_WIDTH[elementType];
    if (width !== undefined) {
      cursor.skip(width * count);
      return;
    }
    for (let i = 0; i < count; i++) skipValue(cursor, elementType);
    return;
  }
  const width = FIXED_WIDTH[type];
  if (width === undefined) throw new Truncated();
  cursor.skip(width);
}

/** `general.architecture` when the header in `bytes` holds it; `null` otherwise (or for GGUF v1). */
export function readGgufArchitecture(bytes: Uint8Array): string | null {
  try {
    const cursor = new Cursor(bytes);
    if (cursor.u32() !== GGUF_MAGIC) return null;
    // v1 used u32 counts; nothing current writes it, and guessing its layout is worse than null.
    if (cursor.u32() < 2) return null;
    cursor.u64(); // tensor count
    const kvCount = cursor.u64();
    for (let i = 0; i < kvCount; i++) {
      const key = cursor.string();
      const type = cursor.u32();
      if (key === ARCH_KEY) return type === STRING_TYPE ? cursor.string() : null;
      skipValue(cursor, type);
    }
    return null;
  } catch (error) {
    // A header cut off mid-KV is the expected "not in this chunk" answer; anything else is a bug.
    if (error instanceof Truncated) return null;
    throw error;
  }
}
