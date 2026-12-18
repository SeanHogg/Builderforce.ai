/**
 * regression (MEM-G121): an analyzer change must re-index stored pages. The crawler folds
 * the analyzer version into the content hash, and the store re-indexes when the hash
 * differs — so a page whose stored hash came from the previous analyzer is re-indexed on
 * its next crawl even though its content is unchanged.
 */
import { describe, expect, it } from 'vitest';
import { extractHtmlDocument } from '../../domain/webSearch/htmlExtraction';
import { sha256Hex } from '../../infrastructure/crypto/digest';
import { WebCrawlerService } from './crawlerService';
import type { CrawlSource, FrontierItem, IndexedDocument, SearchFilters, WebSearchStore } from './ports';

const URL_ = 'https://example.com/start';
const HTML = '<html lang="en"><title>Research</title><main><h1>Battery</h1><p>A sufficiently long useful solid state battery research document for indexing.</p></main></html>';

/** The store's re-index rule, as `PostgresWebSearchStore.storeDocument` applies it: changed ⇔ hash differs. */
class HashComparingStore implements WebSearchStore {
  item: FrontierItem | null = null; storedHash: string | null = null; reindexed = 0;
  async addSource(): Promise<CrawlSource> { throw new Error('not used'); }
  async claim() { const value = this.item; this.item = null; return value; }
  async markFailed() {}
  async markBlocked() {}
  async storeDocument(_item: FrontierItem, document: IndexedDocument) {
    const changed = this.storedHash !== document.contentHash;
    if (changed) this.reindexed += 1;
    this.storedHash = document.contentHash;
    return { id: 'doc-1', changed, duplicate: false };
  }
  async enqueueLinks() { return 0; }
  async getRobots() { return { body: '', expiresAt: new Date(Date.now() + 60_000) }; }
  async putRobots() {}
  async searchCandidates(_tenantId: number, _terms: string[], _filters: SearchFilters) { return { candidates: [], stats: { documentCount: 0, averageLength: 0 } }; }
  async openDocument() { return null; }
  async queueResearch() { return { id: 'r', status: 'crawling', queuedUrls: 0 }; }
  async failResearch() {}
  async getResearch() { return null; }
}

const item = (): FrontierItem => ({
  id: 1, tenantId: 7, url: URL_, normalizedUrl: URL_, domain: 'example.com', depth: 0, attempts: 1,
  source: { id: 'source', tenantId: 7, seedUrl: URL_, allowedDomains: ['example.com'], blockedDomains: [], maxDepth: 2, crawlDelayMs: 1000, perDomainConcurrency: 1, enabled: true },
});

const crawlerFor = (store: HashComparingStore) => new WebCrawlerService(store, {
  fetch: async (url) => ({ url, body: HTML, status: 200, contentType: 'text/html', headers: new Headers() }),
});

describe('regression: an analyzer version bump re-indexes unchanged pages', () => {
  it('re-indexes a page whose stored hash was produced by the previous (unversioned) analyzer', async () => {
    const extracted = extractHtmlDocument(HTML, URL_);
    const store = new HashComparingStore();
    // Analyzer v1 hashed `title\ntext` with no version.
    store.storedHash = await sha256Hex(`${extracted.title ?? ''}\n${extracted.text}`);
    store.item = item();
    const result = await crawlerFor(store).runOne(7);
    expect(result).toMatchObject({ status: 'indexed', changed: true });
    expect(store.reindexed).toBe(1);
  });

  it('does not re-index the same content again under the same analyzer', async () => {
    const store = new HashComparingStore();
    store.item = item();
    await crawlerFor(store).runOne(7);
    store.item = item();
    const second = await crawlerFor(store).runOne(7);
    expect(second).toMatchObject({ status: 'indexed', changed: false });
    expect(store.reindexed).toBe(1);
  });
});
