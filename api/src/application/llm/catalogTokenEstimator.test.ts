import { expect, it } from 'vitest';
import { catalogTokenEstimator, estimateRequestTokens } from './requestFit';

it('matches full JSON estimation across overlapping catalogs and changed descriptions', () => {
  const schema = { function: { name: 'read', description: 'quoted "text"\n' } };
  const updated = { function: { ...schema.function, description: 'new capabilities' } };
  for (const tools of [[], [schema], [schema, updated], [updated]]) {
    const estimate = catalogTokenEstimator(tools);
    for (const messages of [[], [{ role: 'user', content: 'hello' }], null]) {
      expect(estimate(messages)).toBe(estimateRequestTokens(messages, tools));
    }
  }
});
