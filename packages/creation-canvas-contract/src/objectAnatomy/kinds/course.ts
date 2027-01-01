/** A course: modules of lessons, each ending in an assessment, and the courses a learner takes before it. */
import { courseFromNode, type CourseLesson, type CourseModule } from '../../courseDocument.js';
import { analyzeDependencies } from '../../dependencyGraph.js';
import { boundedFlow, chain } from '../flow.js';
import { check, connectedPart, MAX_CHILDREN, partOfFields, stateOf } from '../parts.js';
import { message, nameOr, textOf } from '../text.js';
import type { AnatomyBoard, AnatomyCheck, AnatomyObject, AnatomyText, ObjectAnatomy, ObjectPart } from '../types.js';

const EDIT = { field: 'course' } as const;

/** Module entries are authored data: a malformed one is skipped, and a missing list is an empty one. */
const modulesOf = (object: AnatomyObject): CourseModule[] =>
  courseFromNode(object.data).modules.filter((entry) => !!entry && typeof entry === 'object');
const lessonsOf = (module: CourseModule): CourseLesson[] =>
  (Array.isArray(module.lessons) ? module.lessons.filter((entry) => !!entry && typeof entry === 'object') : []);

/** An assessment that can be taken: a question, and an answer to choose between. */
const hasAssessment = ({ assessment }: CourseModule): boolean =>
  !!textOf(assessment?.question) && Array.isArray(assessment.choices) && assessment.choices.filter((choice) => textOf(choice)).length > 1;

const moduleId = (index: number) => `module:${index}`;
const moduleName = (module: CourseModule, index: number): AnatomyText => nameOr(module.title, message('part.moduleNumber', { number: index + 1 }));

function modulePart(module: CourseModule, index: number): ObjectPart {
  const id = moduleId(index);
  const lessons = lessonsOf(module);
  const empty = message('value.empty');
  return {
    id, name: moduleName(module, index), icon: 'step', detail: message('detail.lessons', { count: lessons.length }), filled: lessons.length > 0, edit: EDIT,
    children: [
      ...lessons.slice(0, MAX_CHILDREN).map((lesson, at): ObjectPart => ({
        id: `${id}/lesson:${at}`, name: nameOr(lesson.title, message('part.lessonNumber', { number: at + 1 })), icon: 'text',
        detail: nameOr(lesson.objective, nameOr(lesson.content, empty)), filled: !!textOf(lesson.content), edit: EDIT,
      })),
      {
        id: `${id}/assessment`, name: message('part.assessment'), icon: 'check',
        detail: nameOr(module.assessment?.question, empty), filled: hasAssessment(module), edit: EDIT,
      },
    ],
  };
}

/** One check per module that falls short, or a single pass. A course with no modules has nothing to hold to the rule yet. */
function perModule(rule: string, modules: readonly CourseModule[], holds: (module: CourseModule) => boolean, partOf: (index: number) => string): AnatomyCheck[] {
  if (!modules.length) return [check(rule, 'unknown', { partId: 'modules' })];
  const failures = modules.flatMap((module, index) => (holds(module) ? [] : [
    check(`${rule}:${index}`, 'fail', { partId: partOf(index), detail: moduleName(module, index) }),
  ]));
  return failures.length ? failures : [check(rule, 'pass', { partId: moduleId(0) })];
}

/**
 * Courses are ordered by `blocks`: the course a learner takes first blocks the next. A loop among them can never be started.
 * Only the courses this one can reach, or be reached from, are its business.
 */
function prerequisitesOrdered(object: AnatomyObject, board: AnatomyBoard): boolean | undefined {
  const courses = new Set(board.objects.filter((other) => other.kind === 'course').map(({ id }) => id));
  const edges = board.connections.filter(({ kind, fromId, toId }) => kind === 'blocks' && courses.has(fromId) && courses.has(toId));
  const related = new Set([object.id]);
  for (const id of related) {
    for (const { fromId, toId } of edges) {
      if (fromId === id) related.add(toId);
      if (toId === id) related.add(fromId);
    }
  }
  const own = edges.filter(({ fromId }) => related.has(fromId));
  return own.length ? !analyzeDependencies([...related].map((id) => ({ id })), own, () => true).cycleDetected : undefined;
}

export const courseAnatomy: ObjectAnatomy<'course'> = {
  parts({ object, board }) {
    const modules = modulesOf(object);
    const course = courseFromNode(object.data);
    return [
      {
        id: 'subject', name: message('part.subject'), icon: 'target', edit: EDIT, filled: !!textOf(course.subject),
        detail: nameOr(course.subject, nameOr(course.description, message('value.empty'))),
      },
      ...(modules.length ? modules.map(modulePart) : [{
        id: 'modules', name: message('part.modules'), icon: 'step' as const, detail: message('value.empty'), filled: false, edit: EDIT,
      }]),
      partOfFields(object, 'description', 'text', ['content']),
      ...connectedPart(object, board),
    ];
  },

  flow({ object }) {
    const modules = modulesOf(object);
    return boundedFlow(
      [
        { id: 'learner', label: message('flow.learner'), kind: 'participant' },
        ...modules.map((module, index) => ({ id: moduleId(index), label: moduleName(module, index), kind: 'participant', partId: moduleId(index) })),
      ],
      // Progress is one learner's, kept on their own card. Nobody counts learners between modules.
      chain(['learner', ...modules.map((_, index) => moduleId(index))], 'control'),
    );
  },

  checks({ object, board }) {
    const modules = modulesOf(object);
    const ordered = prerequisitesOrdered(object, board);
    return [
      check('has_modules', stateOf(modules.length > 0), { partId: modules.length ? moduleId(0) : 'modules' }),
      ...perModule('module_lessons', modules, (module) => lessonsOf(module).length > 0, moduleId),
      ...perModule('module_assessment', modules, hasAssessment, (index) => `${moduleId(index)}/assessment`),
      // A course nobody put an order on has no order to break.
      ...(ordered === undefined ? [] : [check('prerequisites', stateOf(ordered), { partId: 'connections' })]),
    ];
  },
};
