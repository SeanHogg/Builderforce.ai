import { expect, it } from 'vitest';
import { duplicateSyntaxPort } from '../../parse/node/duplicateSyntax.js';
import { syntaxFingerprint } from './syntaxFingerprint.js';

const parse = duplicateSyntaxPort();

it.each([
  ['Room.kt', 'fun present() { button { open = true } }'],
  ['Room.swift', 'func read() { let enabled = settings["enabled"] as? Bool ?? false }'],
  ['Reply.swift', 'func finish() { cont.resume(returning: ()) }'],
  ['Mode.swift', 'enum Mode {\n#if os(macOS)\n case desktop\n#else\n case mobile\n#endif\n}'],
])('keeps valid source measurable with the bundled grammar for %s', async (file, text) => {
  const errors: unknown[] = [];
  const result = await syntaxFingerprint(file!, text!, 'hash', parse, error => errors.push(error));
  expect(errors).toEqual([]);
  expect(result.parseErrors).toBeUndefined();
  expect(result.partial).toBeUndefined();
});

it('reports real syntax errors after a compatibility retry', async () => {
  const errors: unknown[] = [];
  await syntaxFingerprint('Room.kt', 'fun present() { button { open = true }', 'hash', parse, error => errors.push(error));
  expect(errors).toHaveLength(1);
});
