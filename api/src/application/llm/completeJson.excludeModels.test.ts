import { expect, it } from 'vitest';
import { bodyFor } from './completeJson';

const request = { system: 's', user: 'u', maxTokens: 10, useCase: 'test_case' };

it('asks the gateway to route around the named models, and says nothing when there are none', () => {
  expect(bodyFor({ ...request, excludeModels: ['m-1', 'm-2'] })).toMatchObject({ excludeModels: ['m-1', 'm-2'] });
  expect(bodyFor({ ...request, excludeModels: [] })).not.toHaveProperty('excludeModels');
  expect(bodyFor(request)).not.toHaveProperty('excludeModels');
});
