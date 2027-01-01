/**
 * The COURSE document: what a `course` object stores under its `course` field, and the one reader of it.
 *
 * Shared because the course card, the SCORM export and the object anatomy all read the same document. The worked example course,
 * scoring and the LMS package stay in `frontend/src/lib/courseLms.ts`.
 */
export const COURSE_SCHEMA = 'https://builderforce.ai/schemas/course/v1' as const;

export type CourseLesson = {
  id: string;
  title: string;
  objective: string;
  content: string;
  activity: string;
  durationMinutes: number;
};

export type CourseModule = {
  id: string;
  title: string;
  description: string;
  lessons: CourseLesson[];
  assessment: { question: string; choices: string[]; answer: number; explanation: string };
};

export type CanvasCourse = {
  schema: typeof COURSE_SCHEMA;
  version: string;
  language: string;
  /** What this course is ABOUT, in the learner's words. A course object is
   * created empty and carrying only this, which is what makes "Course" a thing
   * you can point at photosynthesis rather than a fixed curriculum. */
  subject: string;
  audience: string;
  description: string;
  estimatedMinutes: number;
  passingScore: number;
  modules: CourseModule[];
  completedLessonIds: string[];
};

/**
 * A course that knows only its subject.
 *
 * This is what dragging "Course" onto the board makes. It used to make the worked LLM course — every course object on the
 * platform, on any subject, arrived as the same modules about tokenizers, and a learner studying photosynthesis had to delete
 * someone else's curriculum before they could start.
 */
export function emptyCourse(subject = ''): CanvasCourse {
  return {
    schema: COURSE_SCHEMA, version: '1.0.0', language: 'en-US', subject,
    audience: '', description: '', estimatedMinutes: 0, passingScore: 80,
    modules: [], completedLessonIds: [],
  };
}

export function courseFromNode(data: Readonly<Record<string, unknown>>): CanvasCourse {
  const base = emptyCourse();
  const candidate = data.course && typeof data.course === 'object' && !Array.isArray(data.course) ? data.course as Partial<CanvasCourse> : {};
  return {
    ...base, ...candidate, schema: COURSE_SCHEMA,
    // An empty module list is a REAL state — a course waiting for its subject to
    // be written. Substituting the LLM course here (which is what used to happen)
    // is how a blank course object came to teach machine learning.
    modules: Array.isArray(candidate.modules) ? candidate.modules.slice(0, 30) as CourseModule[] : [],
    completedLessonIds: Array.isArray(candidate.completedLessonIds) ? candidate.completedLessonIds.filter((id): id is string => typeof id === 'string').slice(0, 500) : [],
    subject: typeof candidate.subject === 'string' ? candidate.subject.slice(0, 300) : base.subject,
  };
}
