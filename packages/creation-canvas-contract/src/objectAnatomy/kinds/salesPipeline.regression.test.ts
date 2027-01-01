import { expect, it } from 'vitest';
import { MAX_CHILDREN } from '../parts.js';
import { objectOf, partOf, read } from '../testSupport.js';

const stagesNamed = (names: readonly string[], count = 1) => names.map((stage) => ({ stage, count, unpriced: 0 }));

it('lists each stage\'s own deals in their order, and no more than an object shows', () => {
  const deals = Array.from({ length: MAX_CHILDREN + 5 }, (_, index) => ({ id: `w${index}`, title: `W${index}`, stage: 'won', priced: true }));
  const reading = read(objectOf('salesPipeline'), { readings: { stages: stagesNamed(['new', 'won']), deals: [{ id: 'n', title: 'N', stage: 'new', priced: true }, ...deals, { id: 'x', title: 'X', stage: 'elsewhere', priced: true }] } });
  expect(partOf(reading, 'stage:new')!.children!.map(({ id }) => id)).toEqual(['deal:n']);
  expect(partOf(reading, 'stage:won')!.children!.map(({ id }) => id)).toEqual(deals.slice(0, MAX_CHILDREN).map(({ id }) => `deal:${id}`));
});

it('regression: a deal is asked for its stage once, however many stages there are', () => {
  for (const count of [10, 30, 100]) {
    let asked = 0;
    const names = Array.from({ length: count }, (_, index) => `stage-${index}`);
    const deals = names.map((stage, index) => ({ id: `d${index}`, title: 'D', priced: true, get stage() { asked += 1; return stage; } }));
    read(objectOf('salesPipeline'), { readings: { stages: stagesNamed(names), deals } });
    expect(asked).toBe(count);
  }
});
