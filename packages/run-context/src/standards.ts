/**
 * The engineering standards as a run-context block: the envelope's `governance:standards` block, for the surfaces that read only
 * the envelope (the on-prem embedded runner). Its text is THE registry's (`@builderforce/agent-tools/standards` `standardsSection`,
 * the one registry and the one renderer every owner and child seam uses too), so there is no second copy of the standards here.
 * A surface whose own seam adds the standards (cloud `ownerRunSystemPrompt`, the VS Code opening) leaves this block out, so no run
 * reads them twice.
 */
import { repositoryStandards, standardsSection } from '@builderforce/agent-tools/standards';
import type { RunContextBlock, RunContextEnvelope } from './blocks.js';

/** Where a repository commits its own standards; their text replaces the registry's. */
export const STANDARDS_PATH = '.builderforce/standards.md';
const STANDARDS_SUBJECT = 'governance:standards';
const STANDARDS_ORDER = 69;

/** The block: the registry's standards, or the repository's own (`override`) as repository-tier guidance. */
export function standardsBlock(override?: string): RunContextBlock {
    const custom = repositoryStandards(override);
    return {
        kind: 'governance',
        subject: STANDARDS_SUBJECT,
        channel: 'system',
        order: STANDARDS_ORDER,
        trustTier: custom ? 'repository' : 'operator',
        ...(custom ? { sourceRef: STANDARDS_PATH } : {}),
        body: '## Engineering standards\n\n' + standardsSection(custom),
    };
}

/**
 * The envelope without its standards block: for a surface whose own seam adds the standards, gated on whether the run can change
 * code and carrying the repository's override (cloud `prepareCloudRun` → `ownerRunSystemPrompt`; VS Code `fetchRunContextSection`
 * → the opening's `standardsOverride`).
 */
export function withoutStandardsBlock(envelope: RunContextEnvelope): RunContextEnvelope {
    return { ...envelope, blocks: envelope.blocks.filter((block) => block.subject !== STANDARDS_SUBJECT) };
}
