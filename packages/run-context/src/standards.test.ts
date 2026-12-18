/** The envelope's standards block renders THE registry (agent-tools' standards), and a surface with its own seam drops it. */
import { describe, expect, it } from 'vitest';
import { STANDARDS_SECTION_HEADING, standardsSection } from '@builderforce/agent-tools/standards';
import { RUN_CONTEXT_CONTRACT_VERSION, standardsBlock, withoutStandardsBlock, type RunContextEnvelope } from './index.js';

const envelope = (blocks: RunContextEnvelope['blocks']): RunContextEnvelope => ({
    contractVersion: RUN_CONTEXT_CONTRACT_VERSION, scope: 'project:1', projectId: 1, generatedAt: '2026-12-18T00:00:00.000Z', blocks,
});

describe('standardsBlock', () => {
    it("regression: renders the one registry's text, not a second list", () => {
        expect(standardsBlock().body).toBe(`## Engineering standards\n\n${standardsSection()}`);
        expect(standardsBlock().body).toContain(STANDARDS_SECTION_HEADING);
    });

    it("regression: a repository's override replaces the registry's text", () => {
        const block = standardsBlock('Use the house style.');
        expect(block.body).toBe(`## Engineering standards\n\n${standardsSection('Use the house style.')}`);
        expect(block.body).not.toContain(STANDARDS_SECTION_HEADING);
        expect(block.sourceRef).toBe('.builderforce/standards.md');
    });
});

describe('withoutStandardsBlock', () => {
    it('regression: drops the standards block and keeps every other block, governance included', () => {
        const governance = { kind: 'governance', subject: 'governance:1:-', body: 'G', channel: 'user', order: 70, trustTier: 'tenant' } as const;
        expect(withoutStandardsBlock(envelope([standardsBlock(), governance])).blocks).toEqual([governance]);
        expect(withoutStandardsBlock(envelope([governance])).blocks).toEqual([governance]);
    });
});
