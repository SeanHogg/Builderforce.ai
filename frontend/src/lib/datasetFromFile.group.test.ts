/** A train.jsonl whose rows carry a `group` reaches the import request with it, so the server keeps the group on one side of the split. */
import { describe, expect, it } from 'vitest';
import type { ImportDatasetRequest } from '@builderforce/model-studio/client';
import { parseJsonlDataset } from './datasetFromFile';

const jsonl = (...rows: unknown[]): string => rows.map((row) => JSON.stringify(row)).join('\n');
const row = { instruction: 'Greet', output: 'Hi' };

describe('the group of a corpus row', () => {
  it('regression: is carried into the import request', () => {
    const examples: ImportDatasetRequest['examples'] = parseJsonlDataset(jsonl({ ...row, group: 'doc-1' }, { ...row, input: 'x', group: 'doc-1' }, row))!;
    expect(examples).toStrictEqual([{ ...row, group: 'doc-1' }, { ...row, input: 'x', group: 'doc-1' }, row]);
  });

  it('null is no group; a malformed one is sent as written, for the server to refuse', () => {
    expect(parseJsonlDataset(jsonl({ ...row, group: null }, { ...row, group: 7 }))).toStrictEqual([row, { ...row, group: 7 }]);
  });
});
