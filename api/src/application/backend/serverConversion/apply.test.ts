import { describe, expect, it, vi } from 'vitest';
import { applyPlan, conversionOwned, type ConversionHandlerStore } from './apply';
import { documentHash } from './documentHash';
import { CLASSIFIER_VERSION, type ClassifiedRoute, type ConversionOutcome, type ConversionPlan, type HandlerSourceBlock } from './types';

const sample = { method: 'GET', path: '/todos', query: {}, body: {} };

/** What the rules generate for a route — the document content, before conversion stamps it. */
const ruleContent = (name: string, bodyHash: string) => ({ name, route: `/${name}`, method: 'GET', verify: 'none', steps: [], respond: { kind: 'json', body: { v: bodyHash } } });

const route = (
  name: string,
  bodyHash: string,
  status: ConversionOutcome['status'],
): ClassifiedRoute => ({
  method: 'GET',
  path: `/api/${name}`,
  params: [],
  file: 'server.ts',
  line: 3,
  bodyHash,
  snippet: '',
  outcome: (status === 'rule'
    ? { status: 'rule', handlerName: name, sample, document: { ...ruleContent(name, bodyHash), source: { file: 'server.ts', line: 3, bodyHash, by: 'rule' } } }
    : status === 'needsAgent'
      ? { status: 'needsAgent', handlerName: name, reason: 'computation', sample }
      : { status: 'unsupported', reason: 'websocket' }) as ConversionOutcome,
});

/** Every rule route waits for a person (round 7); most tests approve `srv-get-todos` up front. */
const APPROVED: ReadonlySet<string> = new Set(['srv-get-todos']);

const plan = (...routes: ClassifiedRoute[]): ConversionPlan => ({
  inventory: { entry: 'server.ts', framework: 'express', routes: [], blockers: [] },
  routes,
  planHash: 'h',
});

/** A handler as conversion stores it: content plus a source block recording the content's hash. */
async function owned(content: Record<string, unknown>, source: Omit<HandlerSourceBlock, 'docHash'>): Promise<Record<string, unknown>> {
  return { ...content, source: { ...source, docHash: await documentHash(content) } };
}
const ruleDoc = (name: string, bodyHash: string, classifier = CLASSIFIER_VERSION) =>
  owned(ruleContent(name, bodyHash), { file: 'server.ts', line: 3, bodyHash, by: 'rule', classifier });

function store(existing: Record<string, Record<string, unknown>> = {}, refuse: Record<string, string> = {}) {
  const docs = new Map(Object.entries(existing));
  const port: ConversionHandlerStore & { save: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> } = {
    readServerHandlers: vi.fn(async () => new Map(docs)),
    save: vi.fn(async (name: string, document: Record<string, unknown>) => {
      if (refuse[name]) return { ok: false as const, reason: refuse[name]!, status: 409 as const };
      docs.set(name, document);
      return { ok: true as const, path: `handlers/${name}.json`, spec: {} as never };
    }),
    remove: vi.fn(async (name: string) => { docs.delete(name); }),
  };
  return port;
}

describe('applyPlan', () => {
  it('regression: republishing an unchanged source writes nothing', async () => {
    const s = store({ 'srv-get-todos': await ruleDoc('srv-get-todos', 'h1') });
    const result = await applyPlan(plan(route('srv-get-todos', 'h1', 'rule')), s);
    expect(s.save).not.toHaveBeenCalled();
    expect(s.remove).not.toHaveBeenCalled();
    expect(result).toMatchObject({ written: [], removed: [], unchanged: ['srv-get-todos'] });
  });

  it('rewrites a rule handler whose route source changed, stamping its hash and classifier', async () => {
    const s = store({ 'srv-get-todos': await ruleDoc('srv-get-todos', 'old') });
    const result = await applyPlan(plan(route('srv-get-todos', 'new', 'rule')), s, [], APPROVED);
    expect(result.written).toEqual(['srv-get-todos']);
    const written = s.save.mock.calls[0]![1] as Record<string, unknown>;
    expect(written.source).toEqual({
      file: 'server.ts', line: 3, bodyHash: 'new', by: 'rule', classifier: CLASSIFIER_VERSION,
      docHash: await documentHash(ruleContent('srv-get-todos', 'new')),
    });
  });

  it('regression: a handler made by an older classifier is rewritten even though its source did not change', async () => {
    const s = store({ 'srv-get-todos': await ruleDoc('srv-get-todos', 'h1', CLASSIFIER_VERSION - 1) });
    const waiting = await applyPlan(plan(route('srv-get-todos', 'h1', 'rule')), s);
    expect(waiting.awaitingApproval).toEqual(['srv-get-todos']);
    const result = await applyPlan(plan(route('srv-get-todos', 'h1', 'rule')), s, [], APPROVED);
    expect(result.written).toEqual(['srv-get-todos']);
  });

  it('regression: a person’s own handler is never overwritten — the 409 is surfaced', async () => {
    const s = store({}, { 'srv-get-todos': 'my-todos already serves GET /todos' });
    const result = await applyPlan(plan(route('srv-get-todos', 'h1', 'rule')), s, [], APPROVED);
    expect(result.conflicts).toEqual([{ name: 'srv-get-todos', reason: 'my-todos already serves GET /todos' }]);
    expect(result.written).toEqual([]);
  });

  it('regression: a srv- file with no source block was hand-written — never overwritten, never removed', async () => {
    const s = store({ 'srv-get-todos': { name: 'srv-get-todos', route: '/todos' }, 'srv-get-mine': { name: 'srv-get-mine' } });
    const result = await applyPlan(plan(route('srv-get-todos', 'h1', 'rule')), s);
    expect(s.save).not.toHaveBeenCalled();
    expect(s.remove).not.toHaveBeenCalled();
    expect(result.conflicts.map((c) => c.name)).toEqual(['srv-get-todos']);
  });

  it('regression: a person who edits a converted handler but keeps its source block owns it from then on', async () => {
    const converted = await ruleDoc('srv-get-todos', 'old');
    const edited = { ...converted, respond: { kind: 'json', body: { mine: true } } };
    const gone = { ...(await ruleDoc('srv-get-gone', 'h0')), respond: { kind: 'json', body: { edited: true } } };
    const s = store({ 'srv-get-todos': edited, 'srv-get-gone': gone });
    expect([...(await conversionOwned(new Map(Object.entries({ edited, gone })))).keys()]).toEqual([]);
    const result = await applyPlan(plan(route('srv-get-todos', 'new', 'rule')), s);
    expect(s.save).not.toHaveBeenCalled();
    expect(s.remove).not.toHaveBeenCalled();
    expect(result.conflicts.map((c) => c.name)).toEqual(['srv-get-todos']);
  });

  it('regression: a route removed from the server deletes its srv- handler', async () => {
    const s = store({ 'srv-get-todos': await ruleDoc('srv-get-todos', 'h1'), 'srv-get-gone': await ruleDoc('srv-get-gone', 'h0') });
    const result = await applyPlan(plan(route('srv-get-todos', 'h1', 'rule')), s);
    expect(s.remove).toHaveBeenCalledWith('srv-get-gone');
    expect(result.removed).toEqual(['srv-get-gone']);
  });

  it('regression: with no server left, every handler conversion made is removed', async () => {
    const s = store({ 'srv-get-todos': await ruleDoc('srv-get-todos', 'h1'), 'srv-get-mine': { name: 'srv-get-mine' } });
    const result = await applyPlan({ routes: [] }, s);
    expect(result.removed).toEqual(['srv-get-todos']);
    expect(s.remove).toHaveBeenCalledTimes(1);
  });

  it('regression: a static respond-only rule route waits for approval, then is written (round 7)', async () => {
    const s = store();
    const statik = plan(route('srv-get-todos', 'h1', 'rule')); // ruleContent: no steps, a literal json body
    const waiting = await applyPlan(statik, s);
    expect(waiting.awaitingApproval).toEqual(['srv-get-todos']);
    expect(waiting.written).toEqual([]);
    expect(s.save).not.toHaveBeenCalled();
    const approved = await applyPlan(statik, s, [], APPROVED);
    expect(approved.written).toEqual(['srv-get-todos']);
  });

  it('regression: an agent handler is flagged stale when its route’s bodyHash changes, and kept', async () => {
    const agentDoc = await owned({ name: 'srv-get-report', steps: [] }, { file: 'server.ts', line: 3, bodyHash: 'old', by: 'agent' });
    const s = store({ 'srv-get-report': agentDoc });
    const result = await applyPlan(plan(route('srv-get-report', 'new', 'needsAgent')), s);
    expect(result.flaggedStale).toEqual(['srv-get-report']);
    expect(s.save).toHaveBeenCalledWith('srv-get-report', { ...agentDoc, source: { ...(agentDoc.source as object), stale: true } });
    expect(s.remove).not.toHaveBeenCalled();

    // Flagged once: the next apply leaves it alone (the flag is in the source block, not the hashed content).
    s.save.mockClear();
    await applyPlan(plan(route('srv-get-report', 'new', 'needsAgent')), s);
    expect(s.save).not.toHaveBeenCalled();
  });

  it('regression: an approved agent handler goes OFFLINE when its route now sits behind a guard (round 6, M1)', async () => {
    const agentDoc = await owned({ name: 'srv-get-report', steps: [] }, { file: 'server.ts', line: 3, bodyHash: 'old', by: 'agent', reason: 'computation' });
    const s = store({ 'srv-get-report': agentDoc });
    const guarded = route('srv-get-report', 'new', 'needsAgent');
    (guarded.outcome as { reason: string }).reason = 'middleware';
    const result = await applyPlan(plan(guarded), s);
    expect(result.removed).toEqual(['srv-get-report']);
    expect(result.flaggedStale).toEqual([]);
    expect(s.remove).toHaveBeenCalledWith('srv-get-report');
  });

  it('regression: a guarded route whose guard source changed takes its agent handler offline too (round 6, M1)', async () => {
    const agentDoc = await owned({ name: 'srv-get-report', steps: [] }, { file: 'server.ts', line: 3, bodyHash: 'old', by: 'agent', reason: 'middleware' });
    const s = store({ 'srv-get-report': agentDoc });
    const guarded = route('srv-get-report', 'guard-edited', 'needsAgent');
    (guarded.outcome as { reason: string }).reason = 'middleware';
    expect((await applyPlan(plan(guarded), s)).removed).toEqual(['srv-get-report']);
  });

  it('a new approval records why the route needed the agent', async () => {
    const s = store();
    await applyPlan(plan(route('srv-get-report', 'h2', 'needsAgent')), s, [{ name: 'srv-get-report', document: { name: 'srv-get-report' } }]);
    expect(s.save.mock.calls[0]![1]).toMatchObject({ source: { by: 'agent', reason: 'computation' } });
  });

  it('writes an approved proposal stamped as the agent’s, for the route’s current hash', async () => {
    const s = store();
    const result = await applyPlan(plan(route('srv-get-report', 'h2', 'needsAgent')), s, [
      { name: 'srv-get-report', document: { name: 'srv-get-report', route: '/report', method: 'GET', verify: 'none' } },
    ]);
    expect(result.written).toEqual(['srv-get-report']);
    expect(s.save.mock.calls[0]![1]).toMatchObject({ source: { file: 'server.ts', line: 3, bodyHash: 'h2', by: 'agent' } });
  });

  it('removes a rule handler for a route the rules no longer convert', async () => {
    const s = store({ 'srv-get-todos': await ruleDoc('srv-get-todos', 'h1') });
    const result = await applyPlan(plan(route('srv-get-todos', 'h2', 'needsAgent')), s);
    expect(result.removed).toEqual(['srv-get-todos']);
  });
});
