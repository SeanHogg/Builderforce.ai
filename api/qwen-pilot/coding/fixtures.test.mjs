import assert from 'node:assert/strict';
import test from 'node:test';
import { train, holdout } from './fixtures.mjs';

const rows = [...train, ...holdout];
const prefix = 'Buggy expression: ';
const scalar = value => typeof value === 'boolean' || Number.isSafeInteger(value);

// Normalize bindings in order of first use while retaining Python keywords, calls and constants.
function normalized(expression, variables) {
  const seen = new Map();
  return expression.replace(/[a-zA-Z_]\w*/g, name => {
    if (!variables.includes(name)) return name;
    if (!seen.has(name)) seen.set(name, '$' + seen.size);
    return seen.get(name);
  }).replace(/\s/g, '');
}

test('training and held-out repairs have distinct tasks, including after variable renaming', () => {
  assert.equal(train.length, 60);
  assert.equal(holdout.length, 30);
  for (const field of ['id', 'instruction', 'input', 'output']) {
    assert.equal(new Set(rows.map(row => row[field])).size, rows.length, field);
  }
  const fixes = new Map();
  const bugs = new Map();
  for (const row of rows) {
    const variables = Object.keys(row.tests[0][0]);
    assert.ok(row.input.startsWith(prefix));
    const bug = normalized(row.input.slice(prefix.length), variables);
    const fix = normalized(row.output, variables);
    assert.notEqual(row.input.slice(prefix.length), row.output, row.id);
    for (const [expression, seen] of [[bug, bugs], [fix, fixes]]) {
      assert.ok(!seen.has(expression), row.id + ' duplicates ' + seen.get(expression));
      seen.set(expression, row.id);
    }
  }
});

test('each expression has five distinct, consistently typed boundary cases', () => {
  for (const row of rows) {
    assert.match(row.instruction, /only the corrected Python expression/);
    assert.doesNotMatch(row.output, /\breturn\b|[\r\n]/);
    assert.equal(row.tests.length, 5, row.id);
    const bindings = row.tests.map(([values]) => values);
    assert.equal(new Set(bindings.map(values => JSON.stringify(values))).size, 5, row.id);
    const types = Object.values(bindings[0]).map(value => typeof value);
    const names = Object.keys(bindings[0]);
    assert.ok(row.instruction.includes('Available variables: ' + names.join(', ') + '.'), row.id);
    for (const [values, expected] of row.tests) {
      assert.deepEqual(Object.keys(values), names, row.id);
      assert.ok(Object.values(values).every(scalar) && scalar(expected), row.id);
      assert.deepEqual(Object.values(values).map(value => typeof value), types, row.id);
      assert.equal(typeof expected, typeof row.tests[0][1], row.id);
    }
    assert.ok(new Set(row.tests.map(([, expected]) => expected)).size > 1, row.id);
  }
});
