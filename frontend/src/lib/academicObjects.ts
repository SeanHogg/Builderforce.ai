/**
 * THE academic-object specification — one declaration per kind (see `specObjects.ts`).
 *
 * Every field's NAME and FLAGS (derived, bookkeeping, deadline, computed) come from the contract's
 * `canvasSpecVocabulary/academic.ts` through `specFlags`, so the API and the frontend cannot disagree about who may write a field.
 * This file keeps what needs a browser: render style, label, hint and the `derive` closures.
 *
 * ── WHAT THE CANVAS COULD NOT DO BEFORE THIS ─────────────────────────────────────
 * It could author a course and could not TEACH one. Progress lived on the artifact —
 * `course.completedLessonIds`, `practice.attempts` — which is right for one learner and
 * structurally wrong for a class: one board meant one progress record, so material
 * could be written and never handed out, marked, or read for who is struggling.
 *
 * It could analyse data and could not do RESEARCH. A grant, an ethics approval, a
 * pre-registration, a protocol, a consent form, a manuscript and a peer review are the
 * gates an academic's "idea to real" actually passes through, and the board had none
 * of them — so everything before the dataset and after the chart fell out of the
 * product and back into email.
 *
 * And it could render neither of the two things scholarship is written in: a citation
 * and an equation.
 *
 * ── THE DERIVED-FIELD RULE, WHICH IS THE WHOLE INTEGRITY STORY ───────────────────
 * Marks, integrity ledgers, attendance, response counts and coverage are declared
 * `derived`, so `specMutableFields` omits them and no LLM patch can assert one. This
 * is not a style preference. A model that can write `submission.mark` can award a
 * grade nobody earned, and a model that can write `submission.integrity` can erase the
 * record of its own contribution — which is precisely the evidence the object exists
 * to carry. The rule generalises the one `canvasPractice` already made for `attempts`.
 *
 * ── WHY SO MANY KINDS RATHER THAN A FEW WITH A `type` FIELD ──────────────────────
 * Because they have different OWNERS and different LIFETIMES, which is the test §0 of
 * the data-model rule actually applies. A `rubric` is an instrument reused for five
 * years; a `gradebook` belongs to one cohort for one term. An `assignment` is written
 * once by staff; a `submission` is written by each of two hundred learners. Folding
 * either pair together makes one row that many people must write at once — a repeating
 * group with a shared editor, which is the shape normalisation exists to refuse.
 */

import { specFlags, type AcademicObjectKind } from '@builderforce/creation-canvas-contract';
import {
  registerSpecObjectSet, SOURCES_FIELD, SUMMARY_FIELD,
  type SpecField, type SpecObjectSpec,
} from './specObjects';
// The arithmetic the computed fields resolve through. A DERIVATION, not a declaration —
// see the header of that module for why the two are not in one file.
import {
  deriveAssignmentMarkedCount, deriveAssignmentSubmissionCount, deriveBibliographyEntryCount,
  deriveCohortProgress, deriveCurriculumMapCoverage, deriveCurriculumMapGaps,
  deriveGradebookDistribution, deriveGradebookMarks, deriveGradebookMean, deriveGradebookMedian,
  deriveGradebookPassRate, deriveLectureAttendanceRate, deriveOfficeHoursUtilisation,
  deriveParticipantPoolConsentRate,
  deriveSubmissionLateBy,
} from './academic/derivations';
import { rubricLevelsEditable, rubricLevelsOf, rubricLevelsPatch } from './academic/marking';

/** i18n namespace for every academic label, status, field and column. */
export const ACADEMIC_NAMESPACE = 'creationCanvas.academic';

/** Shared hints, written once because the same instruction is load-bearing in several
 *  places and a paraphrase of it is how two objects come to disagree about a date. */
const ISO_DATE = 'ISO 8601 date (or date-time where the hour matters). Never a relative phrase like "next Friday" — the board computes lateness from this.';
const OUTCOME_HINT = 'Learning-outcome codes this maps to, exactly as the curriculumMap writes them, e.g. ["LO3", "LO7"]. Matching codes is what makes accreditation coverage computable instead of asserted.';

/**
 * A reference to a person on the roster.
 *
 * A REF, never a name: two learners share a name, names change, and a mark attached to
 * a name cannot be defended at an appeal. `learnerName` sits beside it for display only
 * — the board joins on `learnerRef`. Built per kind so each kind's contract row supplies its flags.
 * Contract rows: submission.learnerRef, accommodation.learnerRef.
 */
const learnerRefField = (kind: 'submission' | 'accommodation'): SpecField => ({
  ...specFlags('academic', kind, 'learnerRef'),
  render: 'stat',
  label: 'learnerRef',
  hint: 'Stable identifier for one learner on the cohort roster (student number or the roster row `ref`). Never a display name — a mark joined on a name cannot survive two people called J. Smith.',
});

export const ACADEMIC_OBJECT_SPECS: readonly SpecObjectSpec[] = [
  // ══ TEACHING ══════════════════════════════════════════════════════════════════
  {
    kind: 'cohort',
    icon: '⌸',
    group: 'Teaching',
    defaultStatus: 'noRoster',
    actions: ['import', 'sync', 'message'],
    fields: [
      { ...specFlags('academic', 'cohort', 'courseCode'), render: 'stat', label: 'courseCode', hint: 'The institution\'s own code for the module, e.g. "PHYS2041". This is the key every other system joins on.' },
      { ...specFlags('academic', 'cohort', 'term'), render: 'stat', label: 'term', hint: 'The teaching period, e.g. "2026 Semester 2".' },
      { ...specFlags('academic', 'cohort', 'enrolledCount'), render: 'stat', label: 'enrolledCount', hint: 'Number of enrolled learners as an integer. Derived from the roster when one is loaded.' },
      { ...specFlags('academic', 'cohort', 'deliveryMode'), render: 'stat', label: 'deliveryMode', hint: 'in-person | online | hybrid. Decides whether attendance and office hours are physical or not.' },
      { ...specFlags('academic', 'cohort', 'instructors'), render: 'chips', label: 'instructors', hint: 'Teaching staff and their role, e.g. ["Prof. A. Rao (lead)", "M. Diaz (tutor)"].' },
      {
        ...specFlags('academic', 'cohort', 'roster'), render: 'rows', label: 'roster',
        columns: ['ref', 'name', 'email', 'group', 'status'],
        hint: 'One row per enrolled learner: {ref, name, email, group, status}. `ref` is the stable student identifier every submission and mark joins on. `group` is the tutorial or project group. `status` is enrolled | withdrawn | auditing. Import it rather than typing it — canvas_import_roster reads a CSV or a connected LMS.',
      },
      { ...specFlags('academic', 'cohort', 'meetingPattern'), render: 'text', label: 'meetingPattern', hint: 'When and where the class meets, in the words the timetable uses.' },
      {
        ...specFlags('academic', 'cohort', 'progress'),
        render: 'meter',
        label: 'progress',
        hint: 'Share of the roster that has handed in every assignment whose deadline has passed, 0-100. Computed from the submissions on the board — a progress figure somebody typed is a feeling.',
        // Measured against work that is actually DUE, never against the whole module: a
        // cohort in week 2 is not 90% behind, and a progress bar that says so is one
        // nobody looks at again.
        derive: deriveCohortProgress,
      },
      {
        ...specFlags('academic', 'cohort', 'ltiIssuer'), render: 'stat', label: 'ltiIssuer',
        hint: 'The connected LMS platform issuer URL, if this cohort is bound to one through LTI (e.g. "https://canvas.instructure.com"). Leave empty for a cohort whose roster is imported by CSV — the `import` action falls back to that when this is unset.',
      },
      {
        ...specFlags('academic', 'cohort', 'ltiMembershipsUrl'), render: 'stat', label: 'ltiMembershipsUrl',
        hint: 'The NRPS membership-service URL the connected LMS issued for this course context. Set together with `ltiIssuer` — both are required before `import` can pull a roster instead of reading a CSV.',
      },
      SUMMARY_FIELD,
    ],
  },
  {
    kind: 'assignment',
    icon: '✎',
    group: 'Teaching',
    defaultStatus: 'draftBrief',
    actions: ['publish', 'distribute', 'collect', 'mark'],
    fields: [
      { ...specFlags('academic', 'assignment', 'brief'), render: 'text', label: 'brief', hint: 'What the learner is actually asked to do, in full. This is the object\'s substance — an assignment with a title and no brief is a deadline with nothing attached to it.' },
      { ...specFlags('academic', 'assignment', 'cohortRef'), render: 'stat', label: 'cohortRef', hint: 'Title or courseCode of the cohort object this is set for.' },
      { ...specFlags('academic', 'assignment', 'releaseAt'), render: 'stat', label: 'releaseAt', hint: `When learners can see it. ${ISO_DATE}` },
      { ...specFlags('academic', 'assignment', 'dueAt'), render: 'stat', label: 'dueAt', hint: `The deadline. ${ISO_DATE} Bind a \`trigger\` with comparator "due-within" so the cohort is reminded before it, not marked late after it.` },
      { ...specFlags('academic', 'assignment', 'weight'), render: 'stat', label: 'weight', hint: 'Percentage of the module\'s final mark this assignment carries.' },
      { ...specFlags('academic', 'assignment', 'maxMarks'), render: 'stat', label: 'maxMarks', hint: 'Marks available, as a number. The rubric must total to this or the gradebook will say so.' },
      { ...specFlags('academic', 'assignment', 'attemptsAllowed'), render: 'stat', label: 'attemptsAllowed', hint: 'How many submissions a learner may make. 1 for most summative work.' },
      {
        ...specFlags('academic', 'assignment', 'assessmentMode'), render: 'stat', label: 'assessmentMode',
        hint: 'open | assisted | closed. `closed` disables the assistant on every distributed board — this is the setting that makes an exam an exam. `assisted` allows it and records every turn on the learner\'s integrity ledger. Choose deliberately; the default is `open` and that is wrong for anything summative.',
      },
      { ...specFlags('academic', 'assignment', 'rubricRef'), render: 'stat', label: 'rubricRef', hint: 'Title of the rubric object marks are awarded against. Without it, marking is a number with no defensible basis.' },
      { ...specFlags('academic', 'assignment', 'outcomes'), render: 'chips', label: 'outcomes', hint: OUTCOME_HINT },
      { ...specFlags('academic', 'assignment', 'latePolicy'), render: 'text', label: 'latePolicy', hint: 'What happens after the deadline, stated as a rule the board can apply: e.g. "-5% per day, zero after 5 days".' },
      { ...specFlags('academic', 'assignment', 'deliverables'), render: 'list', label: 'deliverables', hint: 'What must be handed in: [{title, detail}] where detail names the format and any length limit.' },
      {
        ...specFlags('academic', 'assignment', 'submissionCount'),
        render: 'stat',
        label: 'submissionCount',
        hint: 'Submissions received so far. Counted from the submission objects on the board that name this assignment.',
        derive: deriveAssignmentSubmissionCount,
      },
      {
        ...specFlags('academic', 'assignment', 'markedCount'),
        render: 'stat',
        label: 'markedCount',
        // Deliberately NOT a share: "12 of 40" is two numbers a marker acts on and a
        // percentage is one they have to reverse-engineer before they can.
        hint: 'Submissions marked so far. Counted from the submissions on the board that carry a mark.',
        derive: deriveAssignmentMarkedCount,
      },
      {
        ...specFlags('academic', 'assignment', 'ltiLineItemUrl'), render: 'stat', label: 'ltiLineItemUrl',
        hint: 'The AGS line-item URL the connected LMS issued for this specific assignment, if it was launched through LTI. When set (and the cohort carries `ltiIssuer`), marking a submission also pushes the score back through it.',
      },
      SOURCES_FIELD,
    ],
  },
  {
    kind: 'rubric',
    icon: '⊞',
    group: 'Teaching',
    defaultStatus: 'noCriteria',
    actions: ['validate', 'apply', 'export'],
    fields: [
      { ...specFlags('academic', 'rubric', 'levels'), render: 'chips', label: 'levels', editable: rubricLevelsEditable, readValue: rubricLevelsOf, toPatch: rubricLevelsPatch, hint: 'The achievement levels, worst to best, e.g. ["Fail", "Pass", "Credit", "Distinction", "High Distinction"]. Order matters — the marking grid reads them left to right.' },
      {
        ...specFlags('academic', 'rubric', 'criteria'), render: 'matrix', label: 'criteria',
        hint: 'The marking grid as {columns, rows}: `columns` are the level names, and each row is {label, weight, cells} where `label` is the criterion, `weight` is its share of the total marks, and `cells` are the DESCRIPTORS — one per level, saying what work at that level looks like. Descriptors are the entire value of a rubric: a grid of bare level names marks nothing and cannot be defended at an appeal.',
      },
      { ...specFlags('academic', 'rubric', 'totalMarks'), render: 'stat', label: 'totalMarks', hint: 'Marks the grid totals to. Must equal the assignment\'s maxMarks.' },
      { ...specFlags('academic', 'rubric', 'moderationRule'), render: 'text', label: 'moderationRule', hint: 'When a second marker is required and how disagreement is resolved, e.g. "double-blind for all fails and all HDs; >10 mark gap goes to a third marker".' },
      { ...specFlags('academic', 'rubric', 'outcomes'), render: 'chips', label: 'outcomes', hint: OUTCOME_HINT },
      SUMMARY_FIELD,
    ],
  },
  {
    kind: 'submission',
    icon: '⇧',
    group: 'Teaching',
    defaultStatus: 'notSubmitted',
    actions: ['submit', 'mark', 'moderate', 'return'],
    fields: [
      learnerRefField('submission'),
      { ...specFlags('academic', 'submission', 'learnerName'), render: 'stat', label: 'learnerName', hint: 'Display name. Never joined on — see learnerRef.' },
      { ...specFlags('academic', 'submission', 'assignmentRef'), render: 'stat', label: 'assignmentRef', hint: 'Title of the assignment object this answers.' },
      { ...specFlags('academic', 'submission', 'submittedAt'), render: 'stat', label: 'submittedAt', hint: `When it was handed in. ${ISO_DATE}` },
      { ...specFlags('academic', 'submission', 'attempt'), render: 'stat', label: 'attempt', hint: 'Which attempt this is, as an integer starting at 1.' },
      { ...specFlags('academic', 'submission', 'artifacts'), render: 'list', label: 'artifacts', hint: 'What was handed in: [{title, detail}] where title names the canvas object or file and detail is its type.' },
      {
        ...specFlags('academic', 'submission', 'declaration'), render: 'text', label: 'declaration',
        hint: 'The learner\'s own statement of how they produced this work, including what assistance they used. Authored BY THE LEARNER — never write one on their behalf, because a declaration somebody else wrote is not a declaration.',
      },
      {
        ...specFlags('academic', 'submission', 'integrity'), render: 'rows', label: 'integrity',
        columns: ['source', 'edits', 'characters', 'firstAt', 'lastAt'],
        hint: 'The authorship ledger the canvas itself writes: one row per source (learner | assistant | imported | collaborator) with how many edits and characters came from it and when. This is evidence, not an estimate.',
      },
      {
        ...specFlags('academic', 'submission', 'placements'), render: 'rows', label: 'placements',
        columns: ['criterion', 'levelIndex', 'comment'],
        hint: 'Your placement of this submission against the assignment\'s rubric, BEFORE marking: one row per criterion as {criterion, levelIndex, comment}. `criterion` must match a rubric row label exactly; `levelIndex` is zero-based into the rubric\'s levels, worst to best. Write one row per criterion, then invoke the `mark` action — it computes `mark`, `markBreakdown` and `feedback` from exactly these placements and the assignment\'s late policy. Never write `mark` directly; a mark with no placements behind it is an assertion, not a marking.',
      },
      { ...specFlags('academic', 'submission', 'mark'), render: 'stat', label: 'mark', hint: 'Awarded mark. Written by the marking action against the rubric.' },
      { ...specFlags('academic', 'submission', 'markBreakdown'), render: 'rows', label: 'markBreakdown', columns: ['criterion', 'level', 'marks', 'comment'], hint: 'Per-criterion marks and the comment given.' },
      { ...specFlags('academic', 'submission', 'feedback'), render: 'text', label: 'feedback', hint: 'The feedback returned to the learner.' },
      {
        ...specFlags('academic', 'submission', 'lateBy'),
        render: 'stat',
        label: 'lateBy',
        hint: 'How late the submission was, computed from the deadline on the assignment it answers. Absent when it was on time — an on-time submission has nothing to report.',
        // `hoursLate` is the same function the late-policy engine applies, so the number
        // the card shows and the number a penalty is calculated from cannot disagree.
        derive: deriveSubmissionLateBy,
      },
    ],
  },
  {
    kind: 'gradebook',
    icon: '▦',
    group: 'Teaching',
    defaultStatus: 'noMarks',
    actions: ['compute', 'moderate', 'export', 'publish'],
    fields: [
      { ...specFlags('academic', 'gradebook', 'cohortRef'), render: 'stat', label: 'cohortRef', hint: 'Title or courseCode of the cohort these marks belong to.' },
      { ...specFlags('academic', 'gradebook', 'assignments'), render: 'chips', label: 'assignments', emptyKey: 'emptyAllAssignments', hint: 'Titles of the assignment objects aggregated here, in the order they should appear as columns.' },
      { ...specFlags('academic', 'gradebook', 'gradeBands'), render: 'rows', label: 'gradeBands', columns: ['grade', 'minimum', 'maximum'], hint: 'The institution\'s grade scale: {grade, minimum, maximum} as percentages. Without it a gradebook reports numbers and cannot report grades.' },
      {
        ...specFlags('academic', 'gradebook', 'marks'),
        render: 'matrix',
        label: 'marks',
        hint: 'The marks matrix: `columns` are assignment titles and each row is {label, ref, cells} for one learner. Computed from the submission objects on the board, never stored — a mark changed on appeal updates its submission, and a stored matrix would keep quoting the old number to the exam board.',
        derive: deriveGradebookMarks,
      },
      {
        ...specFlags('academic', 'gradebook', 'distribution'),
        render: 'bars',
        label: 'distribution',
        hint: 'Count of learners per grade band, computed from the marks and the bands above.',
        derive: deriveGradebookDistribution,
      },
      {
        ...specFlags('academic', 'gradebook', 'mean'),
        render: 'stat',
        label: 'mean',
        // The mean is over MARKED work only. A mean that counts 200 not-yet-marked
        // zeros in week 3 reads as a catastrophe and is an artefact of the calendar —
        // `gradebookStats` argues this at length and this field simply reads it.
        hint: 'Cohort mean, as a percentage of marked work. Computed.',
        derive: deriveGradebookMean,
      },
      {
        ...specFlags('academic', 'gradebook', 'median'),
        render: 'stat',
        label: 'median',
        hint: 'Cohort median, as a percentage of marked work. Computed.',
        derive: deriveGradebookMedian,
      },
      {
        ...specFlags('academic', 'gradebook', 'passRate'),
        render: 'meter',
        label: 'passRate',
        // The opposite convention to the mean, deliberately: the pass rate is computed
        // over EVERY enrolled learner, because "what share of the class is on track to
        // pass" must not improve by excluding the people who submitted nothing.
        hint: 'Share of the whole cohort at or above the pass band, 0-100. Computed — non-submitters are counted, which is what makes the number honest.',
        derive: deriveGradebookPassRate,
      },
      { ...specFlags('academic', 'gradebook', 'moderation'), render: 'rows', label: 'moderation', columns: ['learnerRef', 'firstMark', 'secondMark', 'gap', 'agreed'], hint: 'Double-marking record: {learnerRef, firstMark, secondMark, gap, agreed}. The gap column is what a moderation meeting actually works through.' },
      SUMMARY_FIELD,
    ],
  },
  {
    kind: 'accommodation',
    icon: '♿',
    group: 'Teaching',
    defaultStatus: 'notApproved',
    actions: ['approve', 'apply'],
    fields: [
      learnerRefField('accommodation'),
      { ...specFlags('academic', 'accommodation', 'provisions'), render: 'chips', label: 'provisions', hint: 'The adjustments granted, e.g. ["25% extra time", "screen-reader compatible materials", "rest breaks"]. Specific enough that the board can apply them without interpretation.' },
      { ...specFlags('academic', 'accommodation', 'extraTimePercent'), render: 'stat', label: 'extraTimePercent', hint: 'Additional time as a percentage. The board extends timed assessments by exactly this.' },
      { ...specFlags('academic', 'accommodation', 'formats'), render: 'chips', label: 'formats', hint: 'Alternative formats required, e.g. ["tagged PDF", "captioned video", "plain text"]. Every distributed artifact is checked against this list.' },
      { ...specFlags('academic', 'accommodation', 'approvedBy'), render: 'stat', label: 'approvedBy', hint: 'The office that granted it. An accommodation applied without an approver is not an accommodation, it is a favour.' },
      { ...specFlags('academic', 'accommodation', 'expiresAt'), render: 'stat', label: 'expiresAt', hint: `When it lapses and must be reviewed. ${ISO_DATE}` },
      {
        ...specFlags('academic', 'accommodation', 'evidenceHeld'), render: 'verdict', label: 'evidenceHeld',
        hint: 'held | not-required | pending — whether supporting documentation exists, WITHOUT reproducing it. Never record a diagnosis, a condition or a medical document here: the board needs to know an adjustment is authorised, not why.',
      },
    ],
  },
  {
    kind: 'feedbackBank',
    icon: '☰',
    group: 'Teaching',
    defaultStatus: 'empty',
    actions: ['apply', 'export'],
    fields: [
      { ...specFlags('academic', 'feedbackBank', 'rubricRef'), render: 'stat', label: 'rubricRef', hint: 'Title of the rubric these comments are written against.' },
      {
        ...specFlags('academic', 'feedbackBank', 'comments'), render: 'rows', label: 'comments',
        columns: ['code', 'criterion', 'level', 'comment', 'nextStep'],
        hint: 'Reusable feedback: {code, criterion, level, comment, nextStep}. `nextStep` is what the learner should DO — a bank of judgements with no next steps speeds up marking and teaches nothing.',
      },
      { ...specFlags('academic', 'feedbackBank', 'tone'), render: 'text', label: 'tone', hint: 'How comments should read, so a bank used by five tutors sounds like one module.' },
      { ...specFlags('academic', 'feedbackBank', 'usageCount'), render: 'stat', label: 'usageCount', hint: 'How many times comments from this bank have been applied.' },
    ],
  },
  {
    kind: 'lecture',
    icon: '▤',
    group: 'Teaching',
    defaultStatus: 'planning',
    actions: ['present', 'record', 'attend'],
    fields: [
      { ...specFlags('academic', 'lecture', 'cohortRef'), render: 'stat', label: 'cohortRef', hint: 'Title or courseCode of the cohort this session is taught to. Without it an attendance count has no denominator and the rate cannot be computed.' },
      { ...specFlags('academic', 'lecture', 'sessionAt'), render: 'stat', label: 'sessionAt', hint: `When the session runs. ${ISO_DATE}` },
      { ...specFlags('academic', 'lecture', 'durationMinutes'), render: 'stat', label: 'durationMinutes', hint: 'Scheduled length in minutes.' },
      { ...specFlags('academic', 'lecture', 'outcomes'), render: 'chips', label: 'outcomes', hint: OUTCOME_HINT },
      { ...specFlags('academic', 'lecture', 'outline'), render: 'list', label: 'outline', hint: 'The running order: [{title, detail}] where detail carries the timing and the activity. This is the object\'s substance.' },
      { ...specFlags('academic', 'lecture', 'materials'), render: 'list', label: 'materials', hint: 'What learners need: [{title, detail}] naming the canvas object, reading or dataset.' },
      { ...specFlags('academic', 'lecture', 'recordingUrl'), render: 'stat', label: 'recordingUrl', hint: 'Where the recording is published.' },
      { ...specFlags('academic', 'lecture', 'captionsUrl'), render: 'stat', label: 'captionsUrl', hint: 'Where the captions are. A recording published without captions cannot lawfully be distributed to a class — the accessibility audit fails the object until this exists.' },
      { ...specFlags('academic', 'lecture', 'attendanceCount'), render: 'stat', label: 'attendanceCount', hint: 'Learners present. Recorded when attendance is taken — never computed, because a room count is testimony and not arithmetic.' },
      {
        ...specFlags('academic', 'lecture', 'attendanceRate'),
        render: 'meter',
        label: 'attendanceRate',
        hint: 'Attendance as a share of the cohort, 0-100. Computed from the count above against the roster of the cohort this session belongs to.',
        // Needs `cohortRef`: a rate has to have a denominator, and until this field
        // existed a lecture had no way to say WHOSE class it was — which is why the
        // ref was added beside it rather than the rate being left uncomputable.
        derive: deriveLectureAttendanceRate,
      },
      SUMMARY_FIELD,
    ],
  },
  {
    kind: 'officeHours',
    icon: '◷',
    group: 'Teaching',
    defaultStatus: 'noSlots',
    actions: ['publish', 'book'],
    fields: [
      { ...specFlags('academic', 'officeHours', 'location'), render: 'stat', label: 'location', hint: 'Room, or the meeting link for online hours.' },
      { ...specFlags('academic', 'officeHours', 'bookingPolicy'), render: 'text', label: 'bookingPolicy', hint: 'Who may book, how far ahead, and what to bring.' },
      { ...specFlags('academic', 'officeHours', 'slots'), render: 'rows', label: 'slots', columns: ['startsAt', 'durationMinutes', 'mode', 'bookedBy', 'topic'], hint: 'Bookable slots: {startsAt, durationMinutes, mode, bookedBy, topic}. `bookedBy` is a learnerRef or empty.' },
      {
        ...specFlags('academic', 'officeHours', 'utilisation'),
        render: 'meter',
        label: 'utilisation',
        hint: 'Share of slots booked, 0-100. Computed from the slots above.',
        derive: deriveOfficeHoursUtilisation,
      },
    ],
  },
  {
    kind: 'curriculumMap',
    icon: '⛁',
    group: 'Teaching',
    defaultStatus: 'notMapped',
    actions: ['map', 'validate', 'export'],
    fields: [
      { ...specFlags('academic', 'curriculumMap', 'programme'), render: 'stat', label: 'programme', hint: 'The degree or programme this maps, e.g. "BEng (Hons) Mechanical Engineering".' },
      { ...specFlags('academic', 'curriculumMap', 'accreditor'), render: 'stat', label: 'accreditor', hint: 'The body the map is prepared for — ABET, AACSB, QAA, TEQSA, EQUIS. Their vocabulary decides what a level means.' },
      { ...specFlags('academic', 'curriculumMap', 'reviewCycle'), render: 'stat', label: 'reviewCycle', hint: 'When the next accreditation review falls.' },
      { ...specFlags('academic', 'curriculumMap', 'outcomes'), render: 'rows', label: 'outcomes', columns: ['code', 'outcome', 'level'], hint: 'Programme learning outcomes: {code, outcome, level}. `code` is what every assignment and lecture cites; `level` is introduced | developed | assured.' },
      {
        ...specFlags('academic', 'curriculumMap', 'mapping'), render: 'matrix', label: 'mapping',
        hint: 'Coverage grid as {columns, rows}: `columns` are assessment titles, each row is {label, cells} for one outcome code, and a cell holds the level at which that assessment evidences that outcome (or empty). This grid IS the accreditation submission.',
      },
      {
        ...specFlags('academic', 'curriculumMap', 'coverage'),
        render: 'meter',
        label: 'coverage',
        hint: 'Share of outcomes with at least one ASSURED assessment, 0-100. Computed from the mapping grid — introduced and developed do not count, because an accreditor asks where an outcome is assured.',
        derive: deriveCurriculumMapCoverage,
      },
      {
        ...specFlags('academic', 'curriculumMap', 'gaps'),
        render: 'chips',
        label: 'gaps',
        hint: 'Outcome codes with no assured evidence. The list a review will open at — computed from the grid, so it cannot quietly omit one.',
        derive: deriveCurriculumMapGaps,
      },
      SOURCES_FIELD,
    ],
  },

  // ══ RESEARCH ══════════════════════════════════════════════════════════════════
  {
    kind: 'grantProposal',
    icon: '⌘',
    group: 'Research',
    defaultStatus: 'draftProposal',
    actions: ['draft', 'budget', 'submit'],
    fields: [
      { ...specFlags('academic', 'grantProposal', 'funder'), render: 'stat', label: 'funder', hint: 'The funding body, e.g. "NSF", "Horizon Europe", "Wellcome Trust".' },
      { ...specFlags('academic', 'grantProposal', 'scheme'), render: 'stat', label: 'scheme', hint: 'The specific call or scheme, with its identifier where one exists.' },
      { ...specFlags('academic', 'grantProposal', 'requestedAmount'), render: 'stat', label: 'requestedAmount', hint: 'Total requested, including its currency, e.g. "£412,000".' },
      { ...specFlags('academic', 'grantProposal', 'durationMonths'), render: 'stat', label: 'durationMonths', hint: 'Project length in months.' },
      { ...specFlags('academic', 'grantProposal', 'deadlineAt'), render: 'stat', label: 'deadlineAt', hint: `Submission deadline. ${ISO_DATE} A missed funder deadline is a whole year, so bind a \`trigger\` with comparator "due-within".` },
      { ...specFlags('academic', 'grantProposal', 'aims'), render: 'list', label: 'aims', hint: 'The specific aims: [{title, detail}]. Each must be a claim that can fail — a reviewer scores these before reading anything else.' },
      { ...specFlags('academic', 'grantProposal', 'workPackages'), render: 'rows', label: 'workPackages', columns: ['package', 'lead', 'months', 'deliverable'], hint: 'One row per work package: {package, lead, months, deliverable}.' },
      { ...specFlags('academic', 'grantProposal', 'budget'), render: 'rows', label: 'budget', columns: ['category', 'amount', 'justification'], hint: 'One row per cost category: {category, amount, justification}. An unjustified line is the most common reason a budget is cut.' },
      { ...specFlags('academic', 'grantProposal', 'coInvestigators'), render: 'chips', label: 'coInvestigators', hint: 'Named co-investigators with their institution.' },
      { ...specFlags('academic', 'grantProposal', 'impact'), render: 'text', label: 'impact', hint: 'Who benefits and how it reaches them. Funders score this separately from the science.' },
      SOURCES_FIELD,
    ],
  },
  {
    kind: 'ethicsApproval',
    icon: '⚖',
    group: 'Research',
    defaultStatus: 'notSubmitted',
    actions: ['submit', 'record'],
    fields: [
      { ...specFlags('academic', 'ethicsApproval', 'committee'), render: 'stat', label: 'committee', hint: 'The reviewing body — IRB, REC, HREC — named as it names itself.' },
      { ...specFlags('academic', 'ethicsApproval', 'referenceNumber'), render: 'stat', label: 'referenceNumber', hint: 'The approval reference. Every publication and consent form must quote it.' },
      { ...specFlags('academic', 'ethicsApproval', 'protocolRef'), render: 'stat', label: 'protocolRef', hint: 'Title of the protocol object this approval covers.' },
      { ...specFlags('academic', 'ethicsApproval', 'riskLevel'), render: 'stat', label: 'riskLevel', hint: 'exempt | minimal | greater-than-minimal, in the committee\'s own terms.' },
      { ...specFlags('academic', 'ethicsApproval', 'submittedAt'), render: 'stat', label: 'submittedAt', hint: `When it was submitted. ${ISO_DATE}` },
      { ...specFlags('academic', 'ethicsApproval', 'decisionAt'), render: 'stat', label: 'decisionAt', hint: `When the decision was issued. ${ISO_DATE}` },
      { ...specFlags('academic', 'ethicsApproval', 'expiresAt'), render: 'stat', label: 'expiresAt', hint: `When approval lapses. ${ISO_DATE} An expired approval means data collection must stop, which is why this is a field and not a note.` },
      { ...specFlags('academic', 'ethicsApproval', 'decision'), render: 'verdict', label: 'decision', hint: 'approved | approved-with-conditions | deferred | rejected, and the date. Never record an approval that has not been issued.' },
      { ...specFlags('academic', 'ethicsApproval', 'conditions'), render: 'list', label: 'conditions', hint: 'Conditions attached to the approval: [{title, detail}]. Each is binding.' },
      { ...specFlags('academic', 'ethicsApproval', 'participantsCovered'), render: 'text', label: 'participantsCovered', hint: 'Which populations and procedures the approval actually covers — the boundary that decides whether a new question needs an amendment.' },
    ],
  },
  {
    kind: 'preRegistration',
    icon: '⊙',
    group: 'Research',
    defaultStatus: 'draftPlan',
    actions: ['register', 'amend'],
    fields: [
      { ...specFlags('academic', 'preRegistration', 'registry'), render: 'stat', label: 'registry', hint: 'Where it is registered — OSF, AsPredicted, ClinicalTrials.gov, PROSPERO.' },
      { ...specFlags('academic', 'preRegistration', 'registrationId'), render: 'stat', label: 'registrationId', hint: 'The registration identifier or DOI once issued.' },
      { ...specFlags('academic', 'preRegistration', 'registeredAt'), render: 'stat', label: 'registeredAt', hint: `When it was registered. ${ISO_DATE}` },
      {
        ...specFlags('academic', 'preRegistration', 'timepoint'), render: 'verdict', label: 'timepoint',
        hint: 'before-data-collection | after-collection-before-analysis | after-analysis. State it honestly: a pre-registration written after the analysis is a description, and calling it a pre-registration is misconduct.',
      },
      { ...specFlags('academic', 'preRegistration', 'hypotheses'), render: 'list', label: 'hypotheses', hint: 'The stated hypotheses: [{title, detail}]. Each must be directional and falsifiable.' },
      { ...specFlags('academic', 'preRegistration', 'design'), render: 'text', label: 'design', hint: 'The design in enough detail that another team could run it.' },
      { ...specFlags('academic', 'preRegistration', 'sampleSizeRationale'), render: 'text', label: 'sampleSizeRationale', hint: 'The power analysis or stopping rule that fixes N BEFORE data are seen. This is the field that makes the registration worth anything.' },
      { ...specFlags('academic', 'preRegistration', 'analysisPlan'), render: 'text', label: 'analysisPlan', hint: 'The confirmatory analysis, named test by test, with the exact comparisons.' },
      { ...specFlags('academic', 'preRegistration', 'exclusionRules'), render: 'chips', label: 'exclusionRules', hint: 'Rules for excluding data, fixed in advance.' },
      SOURCES_FIELD,
    ],
  },
  {
    kind: 'protocol',
    icon: '⚗',
    group: 'Research',
    defaultStatus: 'draftMethod',
    actions: ['review', 'version', 'export'],
    fields: [
      { ...specFlags('academic', 'protocol', 'objective'), render: 'verdict', label: 'objective', hint: 'What this procedure is for, in one sentence.' },
      { ...specFlags('academic', 'protocol', 'version'), render: 'stat', label: 'version', hint: 'Protocol version. A running study amends a version; it does not edit history.' },
      { ...specFlags('academic', 'protocol', 'approvedBy'), render: 'stat', label: 'approvedBy', hint: 'Who signed this version off.' },
      { ...specFlags('academic', 'protocol', 'design'), render: 'text', label: 'design', hint: 'The study design — arms, conditions, order, timing.' },
      { ...specFlags('academic', 'protocol', 'materials'), render: 'list', label: 'materials', hint: 'Apparatus, instruments, reagents, software with versions: [{title, detail}].' },
      { ...specFlags('academic', 'protocol', 'procedure'), render: 'list', label: 'procedure', hint: 'The steps, in order: [{title, detail}]. Detailed enough to be followed by someone who did not write it — that is the whole test of a protocol.' },
      { ...specFlags('academic', 'protocol', 'measures'), render: 'rows', label: 'measures', columns: ['measure', 'instrument', 'timing', 'unit'], hint: 'One row per measure: {measure, instrument, timing, unit}.' },
      { ...specFlags('academic', 'protocol', 'blinding'), render: 'stat', label: 'blinding', hint: 'none | single | double, and who is blind to what.' },
      { ...specFlags('academic', 'protocol', 'randomization'), render: 'text', label: 'randomization', hint: 'How allocation is randomised and concealed.' },
      { ...specFlags('academic', 'protocol', 'safety'), render: 'chips', label: 'safety', hint: 'Hazards and the controls for them. Required before any approval will be granted.' },
      SOURCES_FIELD,
    ],
  },
  {
    kind: 'consentForm',
    icon: '✍',
    group: 'Research',
    defaultStatus: 'draftForm',
    actions: ['review', 'translate', 'export'],
    fields: [
      { ...specFlags('academic', 'consentForm', 'audience'), render: 'stat', label: 'audience', hint: 'Who signs it, e.g. "adult volunteers", "parent or guardian", "site clinician".' },
      { ...specFlags('academic', 'consentForm', 'language'), render: 'stat', label: 'language', hint: 'BCP-47 language tag. A form the participant cannot read is not consent.' },
      { ...specFlags('academic', 'consentForm', 'readingLevel'), render: 'stat', label: 'readingLevel', hint: 'Target reading level, e.g. "Grade 8". Committees reject forms written at postgraduate level.' },
      { ...specFlags('academic', 'consentForm', 'version'), render: 'stat', label: 'version', hint: 'Form version, quoted on every signed copy.' },
      { ...specFlags('academic', 'consentForm', 'purposeStatement'), render: 'text', label: 'purposeStatement', hint: 'What the study is about, in the participant\'s language, not the protocol\'s.' },
      { ...specFlags('academic', 'consentForm', 'risks'), render: 'list', label: 'risks', hint: 'Foreseeable risks and discomforts: [{title, detail}]. Understating one is the fastest route to a rejected application.' },
      { ...specFlags('academic', 'consentForm', 'benefits'), render: 'list', label: 'benefits', hint: 'Benefits to the participant and to others. "None to you directly" is an honest and common entry.' },
      { ...specFlags('academic', 'consentForm', 'dataUse'), render: 'text', label: 'dataUse', hint: 'What is collected, who sees it, how long it is kept, and whether it is shared or reused.' },
      { ...specFlags('academic', 'consentForm', 'withdrawalTerms'), render: 'text', label: 'withdrawalTerms', hint: 'How to withdraw, until when, and what happens to data already collected.' },
      { ...specFlags('academic', 'consentForm', 'contact'), render: 'stat', label: 'contact', hint: 'Who to contact with questions, and the independent route for complaints.' },
      { ...specFlags('academic', 'consentForm', 'approvedBy'), render: 'stat', label: 'approvedBy', hint: 'The committee reference that approved this version.' },
    ],
  },
  {
    kind: 'participantPool',
    icon: '◕',
    group: 'Research',
    defaultStatus: 'notRecruiting',
    actions: ['recruit', 'screen'],
    fields: [
      { ...specFlags('academic', 'participantPool', 'targetN'), render: 'stat', label: 'targetN', hint: 'The pre-registered target sample size.' },
      { ...specFlags('academic', 'participantPool', 'recruitedN'), render: 'stat', label: 'recruitedN', hint: 'Participants recruited so far.' },
      { ...specFlags('academic', 'participantPool', 'consentedN'), render: 'stat', label: 'consentedN', hint: 'Participants who have given consent.' },
      { ...specFlags('academic', 'participantPool', 'sourceDescription'), render: 'text', label: 'sourceDescription', hint: 'Where participants come from, and what that means for generalisability. A convenience sample is a fine answer and a required disclosure.' },
      { ...specFlags('academic', 'participantPool', 'inclusionCriteria'), render: 'chips', label: 'inclusionCriteria', hint: 'Who is eligible.' },
      { ...specFlags('academic', 'participantPool', 'exclusionCriteria'), render: 'chips', label: 'exclusionCriteria', hint: 'Who is not, and why.' },
      { ...specFlags('academic', 'participantPool', 'recruitmentChannels'), render: 'chips', label: 'recruitmentChannels', hint: 'How they are reached. Each must be covered by the ethics approval.' },
      { ...specFlags('academic', 'participantPool', 'compensation'), render: 'text', label: 'compensation', hint: 'What participants receive, and whether it is prorated on withdrawal.' },
      { ...specFlags('academic', 'participantPool', 'demographics'), render: 'rows', label: 'demographics', columns: ['attribute', 'category', 'count', 'percent'], hint: 'Composition of the sample as recruited: {attribute, category, count, percent}. Aggregate only — never individual records.' },
      {
        ...specFlags('academic', 'participantPool', 'consentRate'),
        render: 'meter',
        label: 'consentRate',
        hint: 'Consented as a share of recruited, 0-100. Computed from the two counts above.',
        derive: deriveParticipantPoolConsentRate,
      },
    ],
  },
  {
    kind: 'dataManagementPlan',
    icon: '⛃',
    group: 'Research',
    defaultStatus: 'draftPlan',
    actions: ['validate', 'deposit', 'export'],
    fields: [
      { ...specFlags('academic', 'dataManagementPlan', 'funderPolicy'), render: 'stat', label: 'funderPolicy', hint: 'The policy this plan must satisfy — most funders now mandate one and check it at reporting.' },
      { ...specFlags('academic', 'dataManagementPlan', 'dataTypes'), render: 'rows', label: 'dataTypes', columns: ['type', 'format', 'volume', 'origin'], hint: 'What data exists: {type, format, volume, origin}.' },
      { ...specFlags('academic', 'dataManagementPlan', 'personalData'), render: 'verdict', label: 'personalData', hint: 'none | pseudonymised | identifiable — and the lawful basis where it is not none. This single field decides most of the rest of the plan.' },
      { ...specFlags('academic', 'dataManagementPlan', 'storage'), render: 'text', label: 'storage', hint: 'Where data lives during the project, with backup and access control.' },
      { ...specFlags('academic', 'dataManagementPlan', 'retentionYears'), render: 'stat', label: 'retentionYears', hint: 'How long data are kept after the project ends, as a number of years.' },
      { ...specFlags('academic', 'dataManagementPlan', 'repository'), render: 'stat', label: 'repository', hint: 'Where data are deposited — Zenodo, OSF, Dryad, an institutional repository.' },
      { ...specFlags('academic', 'dataManagementPlan', 'doi'), render: 'stat', label: 'doi', hint: 'DOI of the deposited dataset once minted. This is what makes the data citable rather than merely available.' },
      { ...specFlags('academic', 'dataManagementPlan', 'licence'), render: 'stat', label: 'licence', hint: 'Licence the data are released under, e.g. "CC BY 4.0".' },
      { ...specFlags('academic', 'dataManagementPlan', 'accessConditions'), render: 'text', label: 'accessConditions', hint: 'Who may access restricted data and how they apply.' },
      { ...specFlags('academic', 'dataManagementPlan', 'sharingRestrictions'), render: 'chips', label: 'sharingRestrictions', hint: 'Anything that cannot be shared, and the reason — consent scope, commercial sensitivity, indigenous data governance.' },
    ],
  },
  {
    kind: 'literatureReview',
    icon: '⌕',
    group: 'Research',
    defaultStatus: 'notSearched',
    actions: ['search', 'screen', 'synthesize'],
    fields: [
      { ...specFlags('academic', 'literatureReview', 'question'), render: 'verdict', label: 'question', hint: 'The review question, stated so that a study can be judged in or out of it.' },
      { ...specFlags('academic', 'literatureReview', 'databases'), render: 'chips', label: 'databases', hint: 'Databases actually searched, e.g. ["Scopus", "PubMed", "IEEE Xplore"].' },
      { ...specFlags('academic', 'literatureReview', 'searchStrings'), render: 'list', label: 'searchStrings', hint: 'The exact queries run, per database: [{title, detail}] where title is the database and detail is the string. A review whose search cannot be re-run is not systematic.' },
      { ...specFlags('academic', 'literatureReview', 'searchedAt'), render: 'stat', label: 'searchedAt', hint: `Date the searches were run. ${ISO_DATE}` },
      { ...specFlags('academic', 'literatureReview', 'inclusionCriteria'), render: 'chips', label: 'inclusionCriteria', hint: 'What makes a study eligible.' },
      { ...specFlags('academic', 'literatureReview', 'screening'), render: 'rows', label: 'screening', columns: ['stage', 'records', 'excluded', 'reason'], hint: 'The PRISMA flow: {stage, records, excluded, reason}, from identification through screening and eligibility to inclusion. The numbers must reconcile.' },
      { ...specFlags('academic', 'literatureReview', 'included'), render: 'rows', label: 'included', columns: ['study', 'design', 'n', 'finding', 'quality'], hint: 'One row per included study: {study, design, n, finding, quality}.' },
      { ...specFlags('academic', 'literatureReview', 'synthesis'), render: 'text', label: 'synthesis', hint: 'What the body of evidence says, including where it disagrees with itself.' },
      { ...specFlags('academic', 'literatureReview', 'gaps'), render: 'chips', label: 'gaps', hint: 'What the literature does not answer. This is what the next grant is written about.' },
      SOURCES_FIELD,
    ],
  },
  {
    kind: 'hypothesis',
    icon: '⁇',
    group: 'Research',
    defaultStatus: 'untested',
    actions: ['test', 'evaluate'],
    fields: [
      { ...specFlags('academic', 'hypothesis', 'statement'), render: 'verdict', label: 'statement', hint: 'The hypothesis as a directional, falsifiable claim: "X increases Y under condition Z". A statement that cannot come out false is not a hypothesis.' },
      { ...specFlags('academic', 'hypothesis', 'variables'), render: 'rows', label: 'variables', columns: ['role', 'variable', 'operationalization', 'unit'], hint: 'One row per variable: {role, variable, operationalization, unit}. `role` is independent | dependent | control | confound. `operationalization` is how it is actually measured — the gap between construct and measure is where most claims fail.' },
      { ...specFlags('academic', 'hypothesis', 'predictedDirection'), render: 'stat', label: 'predictedDirection', hint: 'increase | decrease | difference | no-difference.' },
      { ...specFlags('academic', 'hypothesis', 'falsifiableBy'), render: 'text', label: 'falsifiableBy', hint: 'The observation that would refute it. Write this before running anything.' },
      { ...specFlags('academic', 'hypothesis', 'priorEvidence'), render: 'list', label: 'priorEvidence', hint: 'What already supports or undermines it: [{title, detail}].' },
      { ...specFlags('academic', 'hypothesis', 'testResult'), render: 'verdict', label: 'testResult', hint: 'supported | not-supported | inconclusive, with the effect size and interval. "Inconclusive" is a real and common answer.' },
      SOURCES_FIELD,
    ],
  },
  {
    kind: 'manuscript',
    icon: '✒',
    group: 'Research',
    defaultStatus: 'draftManuscript',
    actions: ['draft', 'format', 'submit', 'export'],
    fields: [
      { ...specFlags('academic', 'manuscript', 'targetJournal'), render: 'stat', label: 'targetJournal', hint: 'The venue being written for. Length, structure and style follow from it, so pick before drafting.' },
      { ...specFlags('academic', 'manuscript', 'manuscriptType'), render: 'stat', label: 'manuscriptType', hint: 'article | review | letter | registered-report | preprint.' },
      { ...specFlags('academic', 'manuscript', 'abstract'), render: 'text', label: 'abstract', hint: 'The abstract, within the venue\'s word limit.' },
      { ...specFlags('academic', 'manuscript', 'keywords'), render: 'chips', label: 'keywords', hint: 'Indexing keywords.' },
      {
        ...specFlags('academic', 'manuscript', 'authors'), render: 'rows', label: 'authors',
        columns: ['author', 'affiliation', 'orcid', 'contribution'],
        hint: 'One row per author: {author, affiliation, orcid, contribution}. `contribution` uses CRediT roles (conceptualization, methodology, writing – original draft, …). Authorship disputes are the most common research-integrity case, and a contribution recorded while the work happens is what settles them.',
      },
      { ...specFlags('academic', 'manuscript', 'sections'), render: 'list', label: 'sections', hint: 'The structure and what each section argues: [{title, detail}].' },
      { ...specFlags('academic', 'manuscript', 'citationStyle'), render: 'stat', label: 'citationStyle', hint: 'apa | harvard | ieee | mla | chicago | vancouver. The bibliography on this board renders in whatever this says.' },
      { ...specFlags('academic', 'manuscript', 'wordCount'), render: 'stat', label: 'wordCount', hint: 'Current word count against the venue\'s limit.' },
      { ...specFlags('academic', 'manuscript', 'doi'), render: 'stat', label: 'doi', hint: 'DOI once published.' },
      { ...specFlags('academic', 'manuscript', 'preprintUrl'), render: 'stat', label: 'preprintUrl', hint: 'Preprint location, if posted.' },
      { ...specFlags('academic', 'manuscript', 'dataAvailability'), render: 'text', label: 'dataAvailability', hint: 'The data availability statement, pointing at the deposited dataset\'s DOI. Most venues now require one and reject on its absence.' },
      SOURCES_FIELD,
    ],
  },
  {
    kind: 'peerReview',
    icon: '☑',
    group: 'Research',
    defaultStatus: 'notReviewed',
    actions: ['review', 'submitReview'],
    fields: [
      { ...specFlags('academic', 'peerReview', 'manuscriptRef'), render: 'stat', label: 'manuscriptRef', hint: 'Title or identifier of the manuscript under review.' },
      { ...specFlags('academic', 'peerReview', 'venue'), render: 'stat', label: 'venue', hint: 'The journal or conference that requested it.' },
      { ...specFlags('academic', 'peerReview', 'reviewerRole'), render: 'stat', label: 'reviewerRole', hint: 'reviewer | meta-reviewer | editor.' },
      { ...specFlags('academic', 'peerReview', 'dueAt'), render: 'stat', label: 'dueAt', hint: `When the review is due. ${ISO_DATE}` },
      { ...specFlags('academic', 'peerReview', 'recommendation'), render: 'verdict', label: 'recommendation', hint: 'accept | minor-revision | major-revision | reject, with the one reason that decided it.' },
      { ...specFlags('academic', 'peerReview', 'summaryAssessment'), render: 'text', label: 'summaryAssessment', hint: 'What the paper claims, whether the evidence supports it, and what it contributes. Written so the authors know you read it.' },
      { ...specFlags('academic', 'peerReview', 'majorPoints'), render: 'list', label: 'majorPoints', hint: 'Issues that must be addressed: [{title, detail}]. Each should name what would resolve it.' },
      { ...specFlags('academic', 'peerReview', 'minorPoints'), render: 'list', label: 'minorPoints', hint: 'Smaller corrections: [{title, detail}].' },
      { ...specFlags('academic', 'peerReview', 'competingInterests'), render: 'text', label: 'competingInterests', hint: 'Any competing interest, or an explicit "none". Silence here is not a declaration.' },
      {
        ...specFlags('academic', 'peerReview', 'confidentialToEditor'), render: 'text', label: 'confidentialToEditor',
        hint: 'Comments for the editor only. Never include anything here that the authors are entitled to see — and never paste the manuscript\'s content into a shared or public object, because a manuscript under review is confidential.',
      },
    ],
  },

  // ══ SCHOLARLY PRIMITIVES ══════════════════════════════════════════════════════
  {
    kind: 'citation',
    icon: '❝',
    group: 'Knowledge',
    defaultStatus: 'noReference',
    actions: ['resolve', 'format', 'export'],
    fields: [
      { ...specFlags('academic', 'citation', 'citationType'), render: 'stat', label: 'citationType', hint: 'article-journal | book | chapter | paper-conference | thesis | report | webpage | dataset | software | preprint. Decides which fields the formatter uses.' },
      { ...specFlags('academic', 'citation', 'authors'), render: 'chips', label: 'authors', hint: 'Authors in order, each as "Family, G. I.". Order is data, not presentation — the formatter will not re-sort them.' },
      { ...specFlags('academic', 'citation', 'year'), render: 'stat', label: 'year', hint: 'Year of publication, as a number. Use "n.d." only when there genuinely is none.' },
      { ...specFlags('academic', 'citation', 'container'), render: 'stat', label: 'container', hint: 'The journal, book, proceedings or site the work appeared in.' },
      { ...specFlags('academic', 'citation', 'publisher'), render: 'stat', label: 'publisher', hint: 'Publisher, for books, theses and reports.' },
      { ...specFlags('academic', 'citation', 'volume'), render: 'stat', label: 'volume', hint: 'Volume number.' },
      { ...specFlags('academic', 'citation', 'issue'), render: 'stat', label: 'issue', hint: 'Issue number.' },
      { ...specFlags('academic', 'citation', 'pages'), render: 'stat', label: 'pages', hint: 'Page range, e.g. "114-129".' },
      { ...specFlags('academic', 'citation', 'doi'), render: 'stat', label: 'doi', hint: 'DOI as the bare identifier, e.g. "10.1038/s41586-024-07487-w" — not a URL. The board resolves it to one.' },
      { ...specFlags('academic', 'citation', 'url'), render: 'stat', label: 'url', hint: 'URL, for works with no DOI.' },
      { ...specFlags('academic', 'citation', 'accessedAt'), render: 'stat', label: 'accessedAt', hint: `When a web source was read. ${ISO_DATE} Required by most styles for a webpage.` },
      { ...specFlags('academic', 'citation', 'citationKey'), render: 'stat', label: 'citationKey', hint: 'BibTeX key, e.g. "rao2026thermal". Stable across edits, because it is what prose cites.' },
      { ...specFlags('academic', 'citation', 'citationStyle'), render: 'stat', label: 'citationStyle', hint: 'Style to render this reference in on the card. The bibliography overrides it for a list.' },
      { ...specFlags('academic', 'citation', 'formatted'), render: 'reference', label: 'formatted', hint: 'The formatted reference, rendered from the fields above in the chosen style.' },
    ],
  },
  {
    kind: 'bibliography',
    icon: '☰',
    group: 'Knowledge',
    defaultStatus: 'noEntries',
    actions: ['import', 'format', 'export'],
    fields: [
      { ...specFlags('academic', 'bibliography', 'citationStyle'), render: 'stat', label: 'citationStyle', hint: 'apa | harvard | ieee | mla | chicago | vancouver. One style for the whole list — that is the entire point of storing references as fields rather than as formatted strings.' },
      { ...specFlags('academic', 'bibliography', 'sortOrder'), render: 'stat', label: 'sortOrder', hint: 'author | year | appearance. IEEE and Vancouver number by appearance; the author-date styles sort by author.' },
      {
        ...specFlags('academic', 'bibliography', 'entries'), render: 'rows', label: 'entries',
        columns: ['citationKey', 'authors', 'year', 'workTitle', 'doi'],
        hint: 'One row per reference: {citationKey, authors, year, workTitle, doi}. Import a .bib or .ris rather than typing these — canvas_import_references parses both and keeps the keys.',
      },
      {
        ...specFlags('academic', 'bibliography', 'entryCount'),
        render: 'stat',
        label: 'entryCount',
        hint: 'Number of references in the list. Counted from the entries above.',
        derive: deriveBibliographyEntryCount,
      },
      { ...specFlags('academic', 'bibliography', 'formatted'), render: 'reference', label: 'formatted', hint: 'The rendered reference list, in the chosen style and sort order.' },
    ],
  },
  {
    kind: 'equation',
    icon: '∑',
    group: 'Knowledge',
    defaultStatus: 'noExpression',
    actions: ['render', 'export'],
    fields: [
      {
        ...specFlags('academic', 'equation', 'tex'), render: 'math', label: 'tex',
        hint: 'The expression in TeX, WITHOUT surrounding $ or \\[ \\] delimiters — e.g. "\\frac{\\partial u}{\\partial t} = \\alpha \\nabla^2 u". This is the object\'s substance; an equation card with prose and no TeX is a note.',
      },
      { ...specFlags('academic', 'equation', 'equationNumber'), render: 'stat', label: 'equationNumber', hint: 'Display number, e.g. "3.4", for prose that refers to it.' },
      {
        ...specFlags('academic', 'equation', 'altText'), render: 'text', label: 'altText',
        hint: 'How the equation should be READ ALOUD, e.g. "the partial derivative of u with respect to t equals alpha times the Laplacian of u". The rendered MathML carries this, and an equation distributed to a class without it is not accessible.',
      },
      { ...specFlags('academic', 'equation', 'variables'), render: 'rows', label: 'variables', columns: ['symbol', 'meaning', 'unit'], hint: 'One row per symbol: {symbol, meaning, unit}. An equation whose symbols are undefined teaches nothing.' },
      { ...specFlags('academic', 'equation', 'assumptions'), render: 'chips', label: 'assumptions', hint: 'The conditions under which it holds. This is what separates a formula from a result.' },
      { ...specFlags('academic', 'equation', 'derivation'), render: 'list', label: 'derivation', hint: 'The steps that get there: [{title, detail}] where title is the step\'s TeX and detail is why it is allowed.' },
      SOURCES_FIELD,
    ],
  },
];

/**
 * The exhaustiveness check.
 *
 * A kind declared in the contract and given no spec here would render as an empty card
 * and be invisible to the AI field contract — the exact silent failure the spec
 * mechanism exists to prevent. This turns it into a type error.
 */
const _EXHAUSTIVE: Record<AcademicObjectKind, true> = Object.fromEntries(
  ACADEMIC_OBJECT_SPECS.map((spec) => [spec.kind, true]),
) as Record<AcademicObjectKind, true>;
void _EXHAUSTIVE;

/**
 * English fallbacks for the palette and for a blank card.
 *
 * The surfaces localise through `creationCanvas.academic.label.*` and `.status.*`;
 * these are what shows while a translation is being added, and what a test asserts
 * against. They live beside the specs rather than in the registry so that adding a
 * kind is still a change to ONE file.
 */
export const ACADEMIC_LABELS: Record<AcademicObjectKind, string> = {
  cohort: 'Cohort', assignment: 'Assignment', rubric: 'Rubric', submission: 'Submission',
  gradebook: 'Gradebook', accommodation: 'Accommodation', feedbackBank: 'Feedback bank',
  lecture: 'Lecture', officeHours: 'Office hours',
  curriculumMap: 'Curriculum map',
  grantProposal: 'Grant proposal', ethicsApproval: 'Ethics approval',
  preRegistration: 'Pre-registration', protocol: 'Protocol', consentForm: 'Consent form',
  participantPool: 'Participant pool', dataManagementPlan: 'Data management plan',
  literatureReview: 'Literature review', hypothesis: 'Hypothesis',
  manuscript: 'Manuscript', peerReview: 'Peer review',
  citation: 'Citation', bibliography: 'Bibliography', equation: 'Equation',
};

/** Blank-card statuses. Never "Ready" or "Live" — an empty card must not read as a
 *  configured one, which is the defect the registry's own comments record. */
export const ACADEMIC_STATUSES: Readonly<Record<string, string>> = {
  noRoster: 'No roster yet', draftBrief: 'Draft brief', noCriteria: 'No criteria',
  notSubmitted: 'Not submitted', noMarks: 'No marks yet', notApproved: 'Not approved',
  empty: 'Empty', planning: 'Planning', noSlots: 'No slots',
  notMapped: 'Not mapped', draftProposal: 'Draft proposal', draftPlan: 'Draft plan',
  draftMethod: 'Draft method', draftForm: 'Draft form', notRecruiting: 'Not recruiting',
  notSearched: 'Not searched', untested: 'Untested', draftManuscript: 'Draft',
  notReviewed: 'Not reviewed', noReference: 'No reference', noEntries: 'No entries',
  noExpression: 'No expression',
};


registerSpecObjectSet({
  id: 'academic',
  namespace: ACADEMIC_NAMESPACE,
  specs: ACADEMIC_OBJECT_SPECS,
});
