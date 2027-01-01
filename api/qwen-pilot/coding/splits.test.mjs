import assert from 'node:assert/strict';
import test from 'node:test';
import { sha } from '../splits.mjs';
import { splitFiles } from './splits.mjs';

test('freeze the first coding comparison and keep checks out of model inputs', () => {
  const files = splitFiles();
  assert.deepEqual(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, sha(v)])), {
    'train.jsonl': 'e9f4dac038e10606045f786da792f3020a78788fa8de9f2a2687b7cfb9f7ef00',
    'holdout.jsonl': 'ac4a6a2dadc8dfef1a4dff83b0b6939145ef6bab9c6bfe8b69fd4dfad60aaa76',
    'checks.json': '974ae34bdc629130fa29361b8a4e4352f40a9b4abf833425b63c3f9f5c2b38cc',
  });
  for (const name of ['train.jsonl', 'holdout.jsonl']) {
    for (const row of files[name].trim().split('\n')) {
      assert.deepEqual(Object.keys(JSON.parse(row)), ['instruction', 'input', 'output']);
    }
  }
});
