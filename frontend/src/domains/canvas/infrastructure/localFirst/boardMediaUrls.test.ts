// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { BlobStore } from './blobStore';
import { boardMediaBytes, hydrateBoardMedia, registerMediaBlob, resolveMarkdownMediaUrl } from './boardMediaUrls';
import { mediaUrl } from './boardRecords';
import { boardOf, uuid } from './boardTestkit';
import { privateUploadUrl } from '@/lib/canvasMediaStore';

/** Only `get` is read here: a blob store holding exactly `held`. */
const blobsHolding = (held: Record<string, Blob>): BlobStore =>
  ({ get: async (id: string) => held[id] }) as unknown as BlobStore;

const png = (): Blob => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });

describe('resolveMarkdownMediaUrl', () => {
  it('resolves media:<id> to the object URL this page registered for it', () => {
    const id = uuid();
    const objectUrl = registerMediaBlob(id, png());
    expect(resolveMarkdownMediaUrl(mediaUrl(id))).toBe(objectUrl);
  });

  it('drops the docx relationship query, which an object URL cannot carry', () => {
    const id = uuid();
    const objectUrl = registerMediaBlob(id, png());
    expect(resolveMarkdownMediaUrl(`${mediaUrl(id)}?docx-rel=rId5`)).toBe(objectUrl);
  });

  it('is undefined for media whose bytes are not on this page', () => {
    expect(resolveMarkdownMediaUrl(`${mediaUrl(uuid())}?docx-rel=rId5`)).toBeUndefined();
  });

  it('returns any other URL unchanged', () => {
    expect(resolveMarkdownMediaUrl('https://files.example/a.png?docx-rel=rId5')).toBe('https://files.example/a.png?docx-rel=rId5');
  });
});

describe('hydrateBoardMedia', () => {
  it('uses retained blobs for uploaded figure URLs and keeps the DOCX relationship', async () => {
    const id = uuid();
    const storageKey = '7/private/media/figure.png';
    const url = privateUploadUrl(storageKey);
    const board = boardOf([{ id: uuid(), type: 'creation', position: { x: 0, y: 0 }, data: {
      kind: 'document', title: 'Report', markdown: `![Chart](${url}?docx-rel=rId5)`,
    } }]);
    const hydrated = await hydrateBoardMedia(blobsHolding({ [id]: png() }), board, [{ id, payload: { status: 'uploaded', storageKey } }]);
    expect(hydrated.nodes[0]!.data.markdown).toBe(`![Chart](${mediaUrl(id)}?docx-rel=rId5)`);
    expect(resolveMarkdownMediaUrl(`${mediaUrl(id)}?docx-rel=rId5`)).toMatch(/^blob:/);
  });
  it('leaves the reference of a missing blob in place, embedded or whole, and the resolver has nothing for it', async () => {
    const missing = uuid();
    const markdown = `![Chart](${mediaUrl(missing)}?docx-rel=rId5)`;
    const board = boardOf([{ id: uuid(), type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'document', title: 'Report', markdown, outputUrl: mediaUrl(missing) } }]);
    const hydrated = await hydrateBoardMedia(blobsHolding({}), board);
    expect(hydrated.nodes[0]!.data).toMatchObject({ markdown, outputUrl: mediaUrl(missing) });
    expect(resolveMarkdownMediaUrl(`${mediaUrl(missing)}?docx-rel=rId5`)).toBeUndefined();
  });

  it('registers a figure embedded in markdown, keeping the text as media:<id> for the renderer to resolve', async () => {
    const id = uuid();
    const markdown = `![Chart](${mediaUrl(id)}?docx-rel=rId5)`;
    const board = boardOf([{ id: uuid(), type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'document', title: 'Report', markdown } }]);
    const hydrated = await hydrateBoardMedia(blobsHolding({ [id]: png() }), board);
    expect(hydrated.nodes[0]!.data.markdown).toBe(markdown);
    expect(resolveMarkdownMediaUrl(`${mediaUrl(id)}?docx-rel=rId5`)).toMatch(/^blob:/);
  });
});

describe('boardMediaBytes', () => {
  it('reads the bytes behind media:<id> or the object URL the open board holds for it, and nothing else', async () => {
    const id = uuid();
    const bytes = png();
    const blobs = blobsHolding({ [id]: bytes });
    const objectUrl = registerMediaBlob(id, bytes);
    expect(await boardMediaBytes(blobs, mediaUrl(id))).toBe(bytes);
    expect(await boardMediaBytes(blobs, objectUrl)).toBe(bytes);
    expect(await boardMediaBytes(blobs, 'https://files.example/a.png')).toBeUndefined();
  });
});
