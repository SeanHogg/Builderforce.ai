/**
 * MEM-13: no host credential travels inside a portable pack. `packFromSnapshot` (every pack's constructor) redacts the
 * prose a review read — fact text, node labels and excerpt badges, card text — and leaves ids, refs and hashes alone.
 */
import { describe, expect, it } from 'vitest';
import type { StoredFact } from '@seanhogg/builderforce-memory/knowledge';
import { redactPackCredentials } from './packCredentials.js';
import { packFromSnapshot, serializePack, type PackSnapshot, type PortableKnowledgePack } from './portablePack.js';

type Entry = PackSnapshot['extracted'][string][number];
const ROOT = 'vscode:env-1';
const TOKEN = 'ghp_abcdefghijklmnopqrstuvwxyz0123456789';
const fact = (content: string): StoredFact => ({ key: 'claim:deploy', content, source: 'review', importance: 0.5, origin: 'model', fileAnchors: [{ path: 'README.md' }] });

function snapshotWith(text: string): PackSnapshot {
    const node = { ref: `src:${ROOT}::README.md#deploy` as Entry['sourceRef'], kind: 'section', label: 'Deploy', pack: 'docs', importance: 0.5, origin: 'extracted' as const, badges: { excerpt: text, words: 9 } };
    return {
        version: 1,
        scopes: [{ rootId: ROOT, title: 'env', packs: ['docs'] }],
        facts: { [ROOT]: [fact(text)] },
        relations: { [ROOT]: [] },
        extracted: { h1: [{ sourceRef: `src:${ROOT}::README.md` as Entry['sourceRef'], sourceHash: 'h1', nodes: [node], edges: [], keys: [] }] },
    };
}

const make = (text: string): PortableKnowledgePack => packFromSnapshot({
    name: 'env', rootId: ROOT, title: 'env', snapshot: snapshotWith(text), now: () => '2026-12-18T00:00:00.000Z',
    cards: [{ id: `src:${ROOT}::README.md#deploy`, text: `README.md Deploy ${text}`, keys: ['readme.md'] }],
});

describe('a pack carries no credential', () => {
    it('regression: a token in a fact, an excerpt badge and a card is redacted when the pack is made', () => {
        const p = make(`Before deploying run export GITHUB_TOKEN=${TOKEN} and DB_PASSWORD=hunter2-compose-secret`);
        const bytes = serializePack(p);
        expect(bytes).not.toContain(TOKEN);
        expect(bytes).not.toContain('hunter2-compose-secret');
        // The names stay: they are what the environment knowledge is about.
        expect(bytes).toContain('GITHUB_TOKEN');
        expect(bytes).toContain('DB_PASSWORD');
    });

    it('leaves refs, hashes and numeric badges untouched', () => {
        const p = make(`token: ${TOKEN}`);
        const e = p.snapshot.extracted['h1']![0]!;
        expect(e.sourceRef).toBe(`src:${ROOT}::README.md`);
        expect(e.sourceHash).toBe('h1');
        expect(e.nodes[0]!.badges!['words']).toBe(9);
        expect(p.cards![0]!.id).toBe(`src:${ROOT}::README.md#deploy`);
    });

    it('regression: a host home folder in prose is masked; a root-relative or system path is not', () => {
        const p = make('Keys live in /home/ada/.ssh and C:\\Users\\ada\\AppData\\cfg.json and /Users/ada/env; see docs/home/page.md and /etc/nginx/nginx.conf');
        const bytes = serializePack(p);
        expect(bytes).not.toMatch(/ada/);
        expect(bytes).toContain('~/.ssh');
        expect(bytes).toContain('docs/home/page.md');
        expect(bytes).toContain('/etc/nginx/nginx.conf');
    });

    it('regression: redaction is idempotent (a made pack is redacted again on install and keeps its bytes)', () => {
        const p = make(`export GITHUB_TOKEN=${TOKEN} under /home/ada/app`);
        expect(serializePack(redactPackCredentials(p))).toBe(serializePack(p));
    });

    it('a pack with nothing to redact keeps its records as they are', () => {
        const clean = make('The service listens on port 8080.');
        const again = redactPackCredentials(clean);
        expect(again.snapshot.extracted['h1']![0]).toBe(clean.snapshot.extracted['h1']![0]);
        expect(again.snapshot.facts[ROOT]![0]).toBe(clean.snapshot.facts[ROOT]![0]);
        expect(serializePack(again)).toBe(serializePack(clean));
    });
});
