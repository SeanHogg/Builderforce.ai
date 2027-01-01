/** A test plan: what it tests, its cases and runs, and the release gate. The gate's verdict is the QA engine's. */
import type { TestPlanReadings } from '../readings.js';
import { boundedFlow, hop, neighboursOf, objectName } from '../flow.js';
import { connectedPart, check, MAX_CHILDREN, partOfFields, partOfObject, stateOf } from '../parts.js';
import { countOf, literal, message, messageAt, nameOr } from '../text.js';
import type { AnatomyCheck, AnatomyIcon, AnatomyInput, AnatomyObject, AnatomyText, ObjectAnatomy, ObjectPart } from '../types.js';

type Input = AnatomyInput<'testPlan'>;
type GateCheck = NonNullable<TestPlanReadings['gate']>['checks'][number];

/** Cases and runs belong to a plan by a connection FROM it, which is how the gate reads them too. */
function membersOf({ object, board }: AnatomyInput, kind: string): AnatomyObject[] {
  const members = neighboursOf(board, object.id).filter(({ object: other, incoming }) => !incoming && other.kind === kind);
  return [...new Map(members.map(({ object: other }) => [other.id, other])).values()];
}

const RUN_STATUSES: ReadonlySet<string> = new Set(['passed', 'failed', 'error', 'skipped']);
const runStatus = (status: string): AnatomyText =>
  (RUN_STATUSES.has(status) ? messageAt(`creationCanvas.node.runStatus_${status}`) : message('detail.run_open'));

function listPart(id: string, icon: AnatomyIcon, children: readonly ObjectPart[]): ObjectPart {
  return {
    id, name: message(`part.${id}`), icon, detail: message('value.items', { count: children.length }), filled: children.length > 0,
    ...(children.length ? { children: children.slice(0, MAX_CHILDREN) } : {}),
  };
}

const PART_OF_RULE: Readonly<Record<string, string>> = { passRate: 'runs', hasRun: 'runs', signOff: 'criteria' };

const DETAIL_OF_RULE: Readonly<Record<string, string>> = {
  passRate: 'gateDetailPassRate', hasRun: 'gateDetailNoRun', openDefects: 'gateDetailDefects', severeDefects: 'gateDetailSevere',
  accessibility: 'gateDetailAccessibility', signOff: 'gateDetailSignOff',
};

/** A suite that never ran, and an audit nobody attached, have not failed. There is nothing to judge yet. */
const lacksEvidence = ({ rule, detail }: GateCheck): boolean => rule === 'hasRun' || (rule === 'accessibility' && detail?.audits === 0);

function gateCheck(entry: GateCheck, index: number): AnatomyCheck {
  const detail = DETAIL_OF_RULE[entry.rule];
  // "Awaiting <owner>" is only true until they sign.
  const settled = entry.rule === 'signOff' && entry.ok;
  return {
    rule: `gate:${entry.rule}:${index}`, label: messageAt(`creationCanvas.node.gateRule_${entry.rule}`),
    state: entry.ok ? 'pass' : lacksEvidence(entry) ? 'unknown' : 'fail', partId: PART_OF_RULE[entry.rule] ?? 'criteria',
    ...(detail && !settled ? { detail: messageAt(`creationCanvas.node.${detail}`, entry.detail) } : {}),
    ...(settled && entry.detail?.owner ? { detail: literal(String(entry.detail.owner)) } : {}),
  };
}

export const testPlanAnatomy: ObjectAnatomy<'testPlan'> = {
  parts(input: Input) {
    const { object, board, readings } = input;
    const cases = membersOf(input, 'testCase');
    const runs = membersOf(input, 'testRun');
    return [
      partOfFields(object, 'target', 'target', ['targetUrl']),
      partOfFields(object, 'routes', 'page', ['routes']),
      listPart('cases', 'check', cases.map((entry) => partOfObject(entry, 'check'))),
      listPart('runs', 'step', runs.map((entry) => partOfObject(entry, 'step'))),
      partOfFields(object, 'criteria', 'check', ['exitCriteria']),
      // The project's own runs against this address. They inform a reader; only runs on the board decide the gate.
      ...(readings?.live ? [listPart('libraryRuns', 'data', readings.live.runs.map((run) => ({
        id: `run:${run.id}`, name: nameOr(run.testName, message('part.untitled')), icon: 'data' as const, detail: runStatus(run.status), filled: true,
      })))] : []),
      ...connectedPart(object, board, new Set([...cases, ...runs].map(({ id }) => id))),
    ];
  },

  flow(input: Input) {
    const { object } = input;
    const cases = membersOf(input, 'testCase');
    const runs = membersOf(input, 'testRun');
    const node = (other: AnatomyObject) => ({ id: other.id, label: objectName(other), kind: 'participant', objectId: other.id });
    const results = (run: AnatomyObject) => (Array.isArray(run.data.results) ? countOf(run.data.results.length) : undefined);
    return boundedFlow([
      { id: object.id, label: objectName(object), kind: 'participant', objectId: object.id },
      ...cases.map(node), ...runs.map(node),
      { id: 'gate', label: message('flow.gate'), kind: 'participant', partId: 'criteria' },
    ], [
      ...cases.map((entry) => hop(object.id, entry.id, 'membership', undefined, message('flow.covers'))),
      ...runs.flatMap((run) => {
        const count = results(run);
        return [
          hop(object.id, run.id, 'control', undefined, message('flow.runs')),
          hop(run.id, 'gate', 'data', count === undefined ? undefined : { state: 'measured', count }, message('flow.results')),
        ];
      }),
    ]);
  },

  checks(input: Input) {
    const gate = input.readings?.gate;
    const cases = check('has_cases', stateOf(membersOf(input, 'testCase').length > 0), { partId: 'cases' });
    if (!gate) return [cases, check('gate_declared', 'unknown', { partId: 'criteria' })];
    return [cases, check('gate_declared', stateOf(gate.checks.length > 0), { partId: 'criteria' }), ...gate.checks.map(gateCheck)];
  },
};
