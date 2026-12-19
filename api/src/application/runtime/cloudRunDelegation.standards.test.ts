/** The cloud owner run's engineering-standards block (D8 §2.2): `cloudRunHost` hands `ownerRunSystemPrompt` the catalog `ownerCatalogOf` derives. */
import { describe, expect, it } from 'vitest';
import { ownerRunSystemPrompt } from '@builderforce/agent-run';
import { STANDARDS_SECTION_HEADING, type ToolSchema } from '@builderforce/agent-tools';
import { RUN_CONTEXT_CONTRACT_VERSION, renderRunContext, standardsBlock, withoutStandardsBlock } from '@builderforce/run-context';
import { childBrief, type CloudChildSpec } from './cloudChildSpec';
import { ownerCatalogOf, type CloudRunDelegation } from './cloudRunDelegation';

const tool = (name: string): ToolSchema => ({ type: 'function', function: { name, description: '', parameters: { type: 'object', properties: {} } } });
const WRITER_TOOLS = [tool('read_file'), tool('write_file'), tool('edit_file')];
const OWNER = { parent: {}, runtime: {} } as unknown as CloudRunDelegation;
const CHILD = { ...OWNER, spec: { rootExecutionId: 1 } } as unknown as CloudRunDelegation;

/** How many times the block opens in the run's system prompt. */
const blocks = (prompt: string): number => prompt.split(STANDARDS_SECTION_HEADING).length - 1;
const promptFor = (opts: Parameters<typeof ownerCatalogOf>[1], tools = WRITER_TOOLS): string =>
  ownerRunSystemPrompt('You run the ticket.', 'Tenant directives.', ownerCatalogOf(tools, opts));

describe('cloud owner run standards', () => {
  it('regression: an owner run with writer tools carries the block exactly once', () => {
    expect(blocks(promptFor({ delegation: OWNER }))).toBe(1);
    expect(blocks(promptFor({}))).toBe(1);
  });

  it('regression: a child delegation gets no owner block (its role decided it in prepareChildStart)', () => {
    expect(ownerCatalogOf(WRITER_TOOLS, { delegation: CHILD })).toBeUndefined();
    expect(blocks(promptFor({ delegation: CHILD }))).toBe(0);
  });

  it('regression: an owner whose writers the policy gates withhold gets no block', () => {
    expect(blocks(promptFor({ delegation: OWNER, policyGates: [{ id: 'read-only', sideEffect: 'mutate', effect: 'block' }] }))).toBe(0);
  });

  it('an owner with no writer tools gets no block', () => {
    expect(blocks(promptFor({ delegation: OWNER }, [tool('read_file'), tool('search_code')]))).toBe(0);
  });
});

describe('cloud standards end to end (prepareCloudRun → cloudRunHost, childBrief)', () => {
  /** The prompt `prepareCloudRun` renders: the assembled envelope (which carries the standards block) without that block. */
  const preparedPrompt = (): string => renderRunContext(withoutStandardsBlock({
    contractVersion: RUN_CONTEXT_CONTRACT_VERSION, scope: 'task:1', projectId: 1, generatedAt: '2026-12-18T00:00:00.000Z',
    blocks: [standardsBlock(), { kind: 'governance', subject: 'governance:1:-', body: 'GOVERNANCE', channel: 'user', order: 70, trustTier: 'tenant' }],
  })).systemPrompt;

  it('regression: the prepared prompt carries no standards, so the owner seam adds them exactly once', () => {
    expect(blocks(preparedPrompt())).toBe(0);
    expect(blocks(ownerRunSystemPrompt(preparedPrompt(), undefined, ownerCatalogOf(WRITER_TOOLS, { delegation: OWNER })))).toBe(1);
  });

  it("regression: the repository's .builderforce/standards.md replaces the registry's text on the owner and its code child", () => {
    const owner = ownerRunSystemPrompt(preparedPrompt(), undefined, ownerCatalogOf(WRITER_TOOLS, { delegation: OWNER }), 'Use the house style.');
    expect(owner.split('Use the house style.').length - 1).toBe(1);
    expect(blocks(owner)).toBe(0);
    const child = childBrief({
      parentExecutionId: 7, rootExecutionId: 7, depth: 1, handle: 'h', label: 'slice', task: 'Change the handler', role: 'code', owner: 'Ada',
    } as CloudChildSpec, preparedPrompt(), 'Use the house style.');
    expect(child.systemPrompt.split('Use the house style.').length - 1).toBe(1);
    expect(blocks(child.systemPrompt)).toBe(0);
  });
});
