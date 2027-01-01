import { describe, expect, it } from 'vitest';
import { connect, faultsOf, hopOf, objectOf, partOf, read, states } from '../testSupport.js';

const NOT_MEASURED = { state: 'not_measured' };

describe('a website', () => {
  const hero = { id: 'hero', kind: 'hero', heading: 'Hello', body: 'We help', cta: 'Start' };
  const pages = [
    { id: 'home', name: 'Home', path: '/', sections: [hero, { id: 'why', kind: 'content', body: '<p>Because</p>' }] },
    { id: 'home', name: 'Home again', path: '/again', sections: [{ id: 'cta', kind: 'cta', cta: 'Buy' }] },
  ];

  it('reads pages as rooms and their sections inside, even when ids repeat', () => {
    const reading = read(objectOf('website', { pages }));
    expect(reading.parts.map(({ name }) => name)).toEqual([{ literal: 'Home' }, { literal: 'Home again' }]);
    expect(reading.parts[0]?.children).toHaveLength(2);
    // Markup is not quoted as if it were a sentence.
    expect(reading.parts[0]?.children?.[1]?.detail).toEqual({ key: 'objectAnatomy.section.content' });
    expect(reading.state).toBe('pass');
    expect(faultsOf(reading)).toEqual([]);
  });

  it('regression: visits and clicks are not measured', () => {
    const { flow } = read(objectOf('website', { pages }));
    expect(flow.edges).toHaveLength(4);
    expect(flow.edges.every(({ measure }) => measure.state === 'not_measured')).toBe(true);
  });

  it('fails a site with no pages, and does not claim to have looked for its hero', () => {
    expect(states(read(objectOf('website')))).toEqual({ has_pages: 'fail', has_hero: 'unknown', beyond_hero: 'unknown' });
    expect(states(read(objectOf('website', { pages: [{ name: 'Home', sections: [hero] }] })))).toEqual({ has_pages: 'pass', has_hero: 'pass', beyond_hero: 'fail' });
  });
});

describe('a course', () => {
  const assessment = { question: 'Why?', choices: ['A', 'B'], answer: 0, explanation: '' };
  const lesson = { id: 'l', title: 'Light', objective: '', content: 'Light is…', activity: '', durationMinutes: 5 };
  const course = (modules: unknown[]) => ({ course: { subject: 'Photosynthesis', modules } });
  const full = { id: 'm', title: 'Basics', description: '', lessons: [lesson], assessment };

  it('passes when every module has a lesson and an assessment', () => {
    const reading = read(objectOf('course', course([full, full])));
    expect(states(reading)).toEqual({ has_modules: 'pass', module_lessons: 'pass', module_assessment: 'pass' });
    expect(partOf(reading, 'module:0/lesson:0')).toMatchObject({ name: { literal: 'Light' }, filled: true });
    expect(hopOf(reading, 'learner', 'module:0')).toEqual(NOT_MEASURED);
    expect(faultsOf(reading)).toEqual([]);
  });

  it('points at the module that has no lesson and the one that cannot be assessed', () => {
    const reading = read(objectOf('course', course([full, { title: 'Empty' }, { ...full, assessment: { ...assessment, choices: ['A'] } }])));
    expect(reading.checks.filter(({ state }) => state === 'fail').map(({ rule, partId }) => [rule, partId])).toEqual([
      ['module_lessons:1', 'module:1'], ['module_assessment:1', 'module:1/assessment'], ['module_assessment:2', 'module:2/assessment'],
    ]);
    expect(faultsOf(reading)).toEqual([]);
  });

  it('has nothing to say about modules it does not have', () => {
    expect(states(read(objectOf('course', course([null]))))).toEqual({ has_modules: 'fail', module_lessons: 'unknown', module_assessment: 'unknown' });
  });

  it('checks the order of its own prerequisites and no one else’s', () => {
    const others = ['b', 'c', 'x', 'y'].map((id) => objectOf('course', {}, id));
    const inOrder = [connect('b', 'it', 'blocks'), connect('it', 'c', 'blocks')];
    const elsewhere = [connect('x', 'y', 'blocks'), connect('y', 'x', 'blocks')];
    const prerequisites = (connections: ReturnType<typeof connect>[]) => read(objectOf('course', course([full])), { others, connections });
    expect(states(prerequisites([...inOrder, ...elsewhere])).prerequisites).toBe('pass');
    const looped = prerequisites([...inOrder, connect('c', 'b', 'blocks')]);
    expect(states(looped).prerequisites).toBe('fail');
    expect(faultsOf(looped)).toEqual([]);
    expect(states(prerequisites(elsewhere))).not.toHaveProperty('prerequisites');
  });
});

describe('a test plan', () => {
  const plan = objectOf('testPlan', { targetUrl: 'https://app.test', exitCriteria: { minPassRate: 95 } });
  const others = [objectOf('testCase', {}, 'case'), objectOf('testRun', { results: [{}, {}] }, 'run'), objectOf('testRun', {}, 'waiting')];
  const connections = [connect('it', 'case'), connect('it', 'run'), connect('it', 'waiting')];

  it('opens its cases and runs, and counts only the results a run recorded', () => {
    const reading = read(plan, { others, connections, readings: { gate: { checks: [{ rule: 'passRate', ok: true, detail: { actual: 100, required: 95 } }] } } });
    expect(partOf(reading, 'object:case')).toMatchObject({ objectId: 'case' });
    expect(hopOf(reading, 'run', 'gate')).toEqual({ state: 'measured', count: 2 });
    expect(hopOf(reading, 'waiting', 'gate')).toEqual(NOT_MEASURED);
    expect(reading.state).toBe('pass');
    expect(faultsOf(reading)).toEqual([]);
  });

  it('regression: a suite that never ran and an audit nobody attached are unknown, not failed', () => {
    const checks: { rule: string; ok: boolean; detail: Record<string, number> }[] = [{ rule: 'hasRun', ok: false, detail: { required: 95 } }, { rule: 'accessibility', ok: false, detail: { audits: 0 } }, { rule: 'accessibility', ok: false, detail: { audits: 1 } }];
    expect(states(read(plan, { others, connections, readings: { gate: { checks } } }))).toEqual({
      has_cases: 'pass', gate_declared: 'pass', 'gate:hasRun:0': 'unknown', 'gate:accessibility:1': 'unknown', 'gate:accessibility:2': 'fail',
    });
  });

  it('stops awaiting an owner who has signed', () => {
    const checks = [{ rule: 'signOff', ok: true, detail: { owner: 'Sam' } }, { rule: 'signOff', ok: false, detail: { owner: 'Ada' } }];
    const reading = read(plan, { readings: { gate: { checks } } });
    expect(reading.checks.at(-2)?.detail).toEqual({ literal: 'Sam' });
    expect(reading.checks.at(-1)?.detail).toEqual({ key: 'creationCanvas.node.gateDetailSignOff', values: { owner: 'Ada' } });
  });

  it('shows the project’s runs without letting them decide the gate', () => {
    const live = { runs: [{ id: 'r', testName: 'Login', status: 'failed' }, { id: 's', testName: null, status: 'running' }] };
    const reading = read(plan, { readings: { gate: { checks: [] }, live } });
    expect(partOf(reading, 'run:r')?.detail).toEqual({ key: 'creationCanvas.node.runStatus_failed' });
    expect(partOf(reading, 'run:s')?.detail).toEqual({ key: 'objectAnatomy.detail.run_open' });
    expect(states(reading)).toEqual({ has_cases: 'fail', gate_declared: 'fail' });
  });
});
