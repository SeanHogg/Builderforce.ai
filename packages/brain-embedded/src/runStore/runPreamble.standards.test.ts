/**
 * The Brain's owner-run engineering-standards gate (D8 §2.2): the REAL preamble (`prepareBrainRun`) opens a top-level run whose
 * catalog can change code with the block exactly once, and never opens a sub-agent's run (`lineage` / `childLineage`) with it —
 * a sub-agent's block was decided by role in `prepareChildStart` and rides its `resolvedSystemPrompt`.
 */
import { describe, expect, it } from 'vitest';
import { STANDARDS_SECTION_HEADING } from '@builderforce/agent-tools';
import { makeCell } from './runCell';
import { prepareBrainRun } from './runPreamble';
import type { BrainRunRequest } from './runTypes';
import type { BrainToolSpec } from '../streamChatCompletion';

const schema = (name: string): BrainToolSpec => ({ type: 'function', function: { name, description: name, parameters: { type: 'object', properties: {} } } }) as BrainToolSpec;
const CODE_TOOLS = ['read_file', 'search_code', 'edit_file', 'write_file'];
const LINEAGE = { rootChatId: 7, ownerKey: 7, ownerName: 'Owner', handle: 'a1', label: 'slice', agent: { ref: 'builderforce', name: 'Helper' }, depth: 1 };
const CHILD_LINEAGE = { parentRunId: 'canvas:m1:brain', owner: 'Brain', depth: 1 };

/** The system prompt the PRODUCTION preamble resolves for a run over `tools`, with the request's extra fields. */
async function systemPromptFor(tools: readonly string[], extra: Partial<BrainRunRequest> = {}, content = 'fix the null check in the parser'): Promise<string> {
  const c = makeCell();
  c.transcript = [{ role: 'user', content }];
  const req = {
    resolvedSystemPrompt: 'You are the editor agent.',
    tools: tools.map(schema),
    runTool: async () => ({ ok: true }),
    stream: async () => { throw new Error('the preamble makes no model call'); },
    chatMode: 'work',
    ...extra,
  } as unknown as BrainRunRequest;
  const run = await prepareBrainRun(1, c, req, 1);
  if (!run) throw new Error('the preamble answered the turn itself');
  return run.systemPrompt;
}

const blocks = (prompt: string): number => prompt.split(STANDARDS_SECTION_HEADING).length - 1;

/** A host that opts into the assembled opening (VS Code sends its fields, the canvas sends `{}`). */
const OPTED_IN: Partial<BrainRunRequest> = { opening: {} };

describe('prepareBrainRun standards', () => {
  it('regression: a top-level owner with code tools that sends an opening opens with the block exactly once', async () => {
    expect(blocks(await systemPromptFor(CODE_TOOLS, OPTED_IN))).toBe(1);
  });

  it('regression: a host that sends no opening keeps its own prompt (legacy contract), so no block', async () => {
    expect(blocks(await systemPromptFor(CODE_TOOLS))).toBe(0);
  });

  it('regression: a sub-agent run (`lineage`) gets no owner block', async () => {
    expect(blocks(await systemPromptFor(CODE_TOOLS, { ...OPTED_IN, lineage: LINEAGE }))).toBe(0);
  });

  it('regression: a canvas clone run (`childLineage`) gets no owner block', async () => {
    expect(blocks(await systemPromptFor(CODE_TOOLS, { ...OPTED_IN, childLineage: CHILD_LINEAGE }))).toBe(0);
  });

  const plan = 'Plan how to refactor the CLI parser. No edits.';
  const shipping = [...CODE_TOOLS, 'git_commit', 'git_push'];

  it.each(['chat', 'work'] as const)('keeps workspace rules and omits execution instructions on a %s plan', async chatMode => {
    const prompt = await systemPromptFor(shipping, { chatMode, opening: {
      rules: 'Use pnpm.', gates: [{ id: 'g', effect: 'block', tool: 'git_push', reason: 'frozen' }],
    } }, plan);
    expect(prompt).toContain('Read-only workspace plan');
    expect(prompt).toContain('Use pnpm.');
    expect(prompt).toContain('frozen');
    expect(prompt).not.toContain('SHIP POLICY');
    expect(prompt).not.toContain('TURN OPERATING CONTRACT');
    expect(blocks(prompt)).toBe(0);
  });

  it('retains explicit standards and keeps the work directives for a subsequent action', async () => {
    expect(await systemPromptFor(shipping, { opening: { standardsOverride: 'Use strict checks.' } }, plan))
      .toContain('Use strict checks.');
    const work = await systemPromptFor(shipping, OPTED_IN, plan + ' Then implement it.');
    expect(blocks(work)).toBe(1);
    expect(work).toContain('MODE: WORK');
    expect(work).toContain('SHIP POLICY');
  });

  it('an owner with no code tools gets no block', async () => {
    expect(blocks(await systemPromptFor(['read_file', 'search_code'], OPTED_IN))).toBe(0);
  });
});
