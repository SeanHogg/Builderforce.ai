import { expect, it } from 'vitest';
import { classifyRequest, hasExplicitQuestionIntent } from './classifyRequest.js';
import { asksForChange } from './requestIntent.js';

it.each([
  'Plan how to add a flag. Do not change any files.',
  'Command line options\nPlan how to add a flag. Do not change any files.',
  'Please plan how to replace the queue without editing files.',
  'Outline a plan for migrating storage. No edits.',
])('treats the subject of an explicitly read-only plan as research: %s', text => {
  expect(hasExplicitQuestionIntent(classifyRequest(text))).toBe(true);
  expect(asksForChange(text)).toBe(false);
});

it.each([
  'Add logging\nPlan how to add a flag. Do not change any files.',
  'Deploy the release\nPlan how to add a flag. Do not change any files.',
  'Plan how to add a flag. Run the tests. No edits.',
  'Implement the plan without changing files.',
  'Plan how to change the queue and then implement it.',
  'Plan how to add a flag. Do not edit files. Then update the tests.',
  'Plan how to add a flag and fix the tests without modifying files.',
  'Plan how to update the release. No edits. Now deploy it.',
])('keeps a separate work order actionable: %s', text => {
  expect(asksForChange(text)).toBe(true);
});
