import { describe, expect, it } from 'vitest';
import { COURSE_SCHEMA, courseFromNode, emptyCourse } from './courseDocument.js';

describe('the course document', () => {
  it('regression: a card with no course reads as an empty one, never as somebody else’s curriculum', () => {
    expect(courseFromNode({})).toEqual(emptyCourse());
    expect(courseFromNode({ course: 'text' }).modules).toEqual([]);
  });

  it('regression: keeps what was written, bounds the lists and restores the schema', () => {
    const read = courseFromNode({ course: {
      schema: 'other', subject: 'x'.repeat(400), passingScore: 60,
      modules: Array.from({ length: 40 }, (_, index) => ({ id: `m${index}` })), completedLessonIds: ['a', 3, 'b'],
    } });
    expect(read).toMatchObject({ schema: COURSE_SCHEMA, passingScore: 60, completedLessonIds: ['a', 'b'] });
    expect(read.subject).toHaveLength(300);
    expect(read.modules).toHaveLength(30);
  });
});
