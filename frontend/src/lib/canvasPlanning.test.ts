import { expect, it } from 'vitest';
import { requestsCanvasMutation } from './canvasTurnOutcome';

it('regression: keeps advisory planning separate from authoring a plan or executing a follow-up', () => {
  expect(requestsCanvasMutation('Plan how to add logging. Do not change any files.')).toBe(false);
  expect(requestsCanvasMutation('Plan a launch campaign')).toBe(true);
  expect(requestsCanvasMutation('Plan how to migrate. Create a timeline.')).toBe(true);
});
