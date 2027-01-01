/** A workflow: its steps, the edges between them, and the rules the server compiles it by (`workflowGraphProblems`). */
import { workflowGraphProblems, type WorkflowGraphProblem } from '../../workflowGraphProblems.js';
import type { WorkflowReadings } from '../readings.js';
import { boundedFlow, connectionFlow, hop } from '../flow.js';
import { check, connectedPart, MAX_CHILDREN, partOfFields } from '../parts.js';
import { message, nameOr } from '../text.js';
import type { AnatomyCheck, AnatomyText, ObjectAnatomy } from '../types.js';

type Definition = NonNullable<WorkflowReadings['live']>['definition'];
type Step = Definition['nodes'][number];

const stepName = (step: Step): AnatomyText => nameOr(step.label, step.kindName);

/** Repeated ids are a fault the checks report; a part list needs each id once. */
const distinctSteps = (definition: Definition | undefined): Step[] =>
  [...new Map((definition?.nodes ?? []).map((step) => [step.id, step])).values()];

/** The parts a check may point at: a step past the listing limit is pointed at through the list itself. */
function stepPartId(definition: Definition | undefined, nodeId: string): string {
  const index = distinctSteps(definition).findIndex((step) => step.id === nodeId);
  return index >= 0 && index < MAX_CHILDREN ? `step:${nodeId}` : 'steps';
}

const RULES = ['has_steps', 'edges_connect', 'unique_steps', 'no_cycle'] as const;
type Rule = (typeof RULES)[number];

const RULE_OF: Readonly<Record<WorkflowGraphProblem['code'], Rule>> = {
  no_nodes: 'has_steps', unknown_source: 'edges_connect', unknown_target: 'edges_connect', duplicate_node: 'unique_steps', cycle: 'no_cycle',
};

function failure(problem: WorkflowGraphProblem, index: number, definition: Definition): AnatomyCheck {
  const rule = `${RULE_OF[problem.code]}:${index}`;
  switch (problem.code) {
    case 'no_nodes': return check(rule, 'fail', { partId: 'steps' });
    case 'cycle': {
      const stuck = new Set(problem.nodeIds);
      return check(rule, 'fail', {
        partId: stepPartId(definition, problem.nodeIds[0]!),
        detail: message('detail.cycle', { steps: { join: 'items', list: distinctSteps(definition).filter(({ id }) => stuck.has(id)).slice(0, 6).map(stepName) } }),
      });
    }
    case 'duplicate_node': return check(rule, 'fail', { partId: stepPartId(definition, problem.nodeId) });
    default: return check(rule, 'fail', { partId: 'steps', detail: message('detail.missing_step', { step: problem.nodeId }) });
  }
}

export const workflowAnatomy: ObjectAnatomy<'workflow'> = {
  parts({ object, board, readings }) {
    const definition = readings?.live?.definition;
    const steps = distinctSteps(definition);
    return [
      {
        id: 'steps', name: message('part.steps'), icon: 'step', filled: steps.length > 0,
        detail: definition ? message('value.items', { count: steps.length }) : message('detail.not_loaded'),
        ...(steps.length ? {
          children: steps.slice(0, MAX_CHILDREN).map((step) =>
            ({ id: `step:${step.id}`, name: stepName(step), icon: 'step' as const, detail: step.kindName, filled: true })),
        } : {}),
      },
      partOfFields(object, 'description', 'text', ['content']),
      partOfFields(object, 'approval', 'check', ['approvalMode']),
      ...connectedPart(object, board),
    ];
  },

  flow({ object, board, readings }) {
    const definition = readings?.live?.definition;
    if (!definition) return connectionFlow(object, board);
    return boundedFlow(
      distinctSteps(definition).map((step) => ({ id: step.id, label: stepName(step), kind: 'participant', partId: stepPartId(definition, step.id) })),
      // The graph says what may run next. How often each edge was taken is not recorded.
      definition.edges.map((edge) => hop(edge.source, edge.target, 'control')),
    );
  },

  checks({ readings }) {
    const definition = readings?.live?.definition;
    if (!definition) return RULES.map((rule) => check(rule, 'unknown', { partId: 'steps' }));
    const problems = workflowGraphProblems(definition);
    const broken = new Set(problems.map((problem) => RULE_OF[problem.code]));
    // A graph with no steps, or with an edge to nowhere, was never searched for the later faults.
    const searched = (rule: Rule) => !broken.has('has_steps') && (rule !== 'no_cycle' || !broken.has('edges_connect'));
    return [
      ...problems.slice(0, MAX_CHILDREN).map((problem, index) => failure(problem, index, definition)),
      ...RULES.filter((rule) => !broken.has(rule)).map((rule) => check(rule, searched(rule) ? 'pass' : 'unknown', { partId: 'steps' })),
    ];
  },
};
