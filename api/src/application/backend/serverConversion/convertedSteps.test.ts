/**
 * Round 5, M2: what the `server-to-handlers` skill and the agent's brief tell the agent
 * is exactly what `validateProposal.outOfScopeStep` accepts — one list, no drift.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../task/TaskService', () => ({ TaskService: class {} }));
vi.mock('../../../infrastructure/repositories/TaskRepository', () => ({ TaskRepository: class {} }));
vi.mock('../../../infrastructure/repositories/ProjectRepository', () => ({ ProjectRepository: class {} }));
vi.mock('../../../buildRuntimeService', () => ({ buildRuntimeService: () => ({}) }));
vi.mock('../../runtime/dispatchCloudRun', () => ({ dispatchCloudRunForTask: vi.fn(), dispatchError: vi.fn() }));

import { getBuiltinSkillBody } from '../../artifact/builtinSkills';
import { parseHandlerSpec } from '../handlerSpec';
import { conversionBrief } from './agentRun';
import { CONVERTED_STEP_DOCS, CONVERTED_STEP_KINDS, SERVER_TO_HANDLERS_SKILL, type ConvertedStepKind } from './convertedSteps';
import type { ConversionPlan } from './types';
import { outOfScopeStep } from './validateProposal';

/** One minimal step of every documented kind, as the skill describes it. */
const EXAMPLE: Record<ConvertedStepKind, Record<string, unknown>> = {
  set: { kind: 'set', id: 's', value: '{{body.name}}' },
  data: { kind: 'data', id: 'd', collection: 'srv-todos' },
  dataWrite: { kind: 'dataWrite', id: 'w', collection: 'srv-todos', record: '{{body}}' },
  connector: { kind: 'connector', id: 'c', connector: 'stripe', action: 'get_customer', input: {} },
  llm: { kind: 'llm', id: 'l', prompt: 'hi' },
};

const specWith = (step: Record<string, unknown>) => {
  const parsed = parseHandlerSpec({ route: '/x', method: 'POST', verify: 'none', steps: [step], respond: { kind: 'empty' } }, 'srv-post-x');
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.spec;
};

const plan: ConversionPlan = {
  inventory: { entry: 'server.ts', framework: 'express', routes: [], blockers: [] },
  planHash: 'p',
  routes: [
    {
      method: 'GET', path: '/api/todos', params: [], file: 'server.ts', line: 3, bodyHash: 'a', snippet: '',
      outcome: { status: 'rule', handlerName: 'srv-get-todos', sample: { method: 'GET', path: '/todos', query: {}, body: {} }, document: { steps: [{ kind: 'data', id: 'rows', collection: 'srv-todos' }] } },
    },
    {
      method: 'GET', path: '/api/report', params: [], file: 'server.ts', line: 9, bodyHash: 'b', snippet: '',
      outcome: { status: 'needsAgent', reason: 'control-flow', handlerName: 'srv-get-report', sample: { method: 'GET', path: '/report', query: {}, body: {} } },
    },
  ],
};

describe('converted step vocabulary', () => {
  it('regression: every step kind the skill documents passes outOfScopeStep', () => {
    expect(Object.keys(EXAMPLE).sort()).toEqual([...CONVERTED_STEP_KINDS].sort());
    for (const kind of CONVERTED_STEP_KINDS) expect(outOfScopeStep(specWith(EXAMPLE[kind]))).toBeNull();
  });

  it('regression: the skill documents exactly those kinds — never entity — and the srv- rule', () => {
    const readme = getBuiltinSkillBody(SERVER_TO_HANDLERS_SKILL)!.readme;
    for (const kind of CONVERTED_STEP_KINDS) expect(readme).toContain(CONVERTED_STEP_DOCS[kind]);
    expect(readme).not.toMatch(/"kind": "entity"/);
    expect(readme).toContain('srv-');
    expect(readme).not.toContain('collection of the same name');
    expect(outOfScopeStep({ steps: [{ kind: 'entity', id: 'e', domain: 'd', objectKind: 'k' }] } as never)).toMatch(/entity/);
    expect(outOfScopeStep(specWith({ kind: 'data', id: 'd', collection: 'signups' }))).toMatch(/srv-/);
  });

  it('regression: the brief names the srv- rule, the allowed kinds and the names the plan assigned', () => {
    const brief = conversionBrief(plan)!.description;
    expect(brief).toContain('`srv-`');
    expect(brief).toContain(`Allowed step kinds: ${CONVERTED_STEP_KINDS.join(', ')}`);
    expect(brief).toContain('Collections this plan already uses: srv-todos');
  });
});
