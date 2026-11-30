import { describe, expect, it } from 'vitest';
import { mediaIdsIn, mediaUrl, replaceMediaRefs, rewriteMediaRefs, sameExceptMediaUrls } from './boardRecords';

const MEDIA = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const UPLOADED = { url: 'https://api.example/api/brain/uploads/7/private/media/a.png', storageKey: '7/private/media/a.png' };

describe('replaceMediaRefs', () => {
  it('hands every reference to the map with its decoded docx relationship, and keeps one the map declines', () => {
    const seen: Array<[string, string | undefined]> = [];
    const text = `![a](media:${MEDIA}?docx-rel=rId%205) and ![b](media:${OTHER})`;
    const out = replaceMediaRefs(text, (id, rel) => { seen.push([id, rel]); return id === MEDIA ? 'X' : undefined; });
    expect(seen).toEqual([[MEDIA, 'rId 5'], [OTHER, undefined]]);
    expect(out).toBe(`![a](X) and ![b](media:${OTHER})`);
  });

  it('is the same reference rule mediaIdsIn finds ids by', () => {
    expect(mediaIdsIn({ markdown: `![a](media:${MEDIA}?docx-rel=rId5)` })).toEqual([MEDIA]);
  });
});

describe('rewriteMediaRefs', () => {
  it('rewrites a media field to the uploaded URL and sets storageKey beside it', () => {
    expect(rewriteMediaRefs({ outputUrl: mediaUrl(MEDIA) }, MEDIA, UPLOADED)).toEqual({ outputUrl: UPLOADED.url, storageKey: UPLOADED.storageKey });
  });

  it('sets sourceFileKey — not storageKey — beside a retained attachment source', () => {
    expect(rewriteMediaRefs({ sourceMediaUrl: mediaUrl(MEDIA) }, MEDIA, UPLOADED)).toEqual({ sourceMediaUrl: UPLOADED.url, sourceFileKey: UPLOADED.storageKey });
  });

  it('rewrites a reference embedded in markdown, with no companion key', () => {
    const rewritten = rewriteMediaRefs({ markdown: `Intro\n\n![Chart](media:${MEDIA})\n` }, MEDIA, UPLOADED);
    expect(rewritten).toEqual({ markdown: `Intro\n\n![Chart](${UPLOADED.url})\n` });
  });

  it('keeps an imported Word figure\'s docx relationship on the uploaded URL', () => {
    const rewritten = rewriteMediaRefs({ markdown: `![Chart](media:${MEDIA}?docx-rel=rId5)` }, MEDIA, { ...UPLOADED, url: `${UPLOADED.url}?v=1` });
    expect(rewritten).toEqual({ markdown: `![Chart](${UPLOADED.url}?v=1&docx-rel=rId5)` });
  });

  it('leaves other media where it is', () => {
    const value = { markdown: `![b](media:${OTHER})`, outputUrl: mediaUrl(OTHER) };
    expect(rewriteMediaRefs(value, MEDIA, UPLOADED)).toEqual(value);
  });
});

describe('sameExceptMediaUrls', () => {
  it('treats a rewritten attachment source and its key as a merge', () => {
    expect(sameExceptMediaUrls(
      { title: 'scan.pdf', sourceMediaUrl: mediaUrl(MEDIA) },
      { title: 'scan.pdf', sourceMediaUrl: UPLOADED.url, sourceFileKey: UPLOADED.storageKey },
    )).toBe(true);
  });

  it('does NOT treat a text body that changed only in its figure URLs as a merge (known limitation)', () => {
    expect(sameExceptMediaUrls(
      { markdown: `![Chart](media:${MEDIA})` },
      { markdown: `![Chart](${UPLOADED.url})` },
    )).toBe(false);
  });
});
