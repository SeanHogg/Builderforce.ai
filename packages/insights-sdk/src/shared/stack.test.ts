import { describe, expect, it } from 'vitest';
import { errorFingerprint, firstFrame, parseStack } from './stack';

describe('parseStack', () => {
  it('parses V8 frames with and without a function name', () => {
    expect(parseStack('Error: boom\n    at foo (app.js:10:5)\n    at lib.js:2:1')).toEqual([
      { function: 'foo', file: 'app.js', line: 10, column: 5 },
      { function: null, file: 'lib.js', line: 2, column: 1 },
    ]);
  });

  it('parses Firefox / Safari frames', () => {
    expect(parseStack('foo@app.js:10:5')).toEqual([{ function: 'foo', file: 'app.js', line: 10, column: 5 }]);
  });

  it('is undefined without a stack or without any recognisable frame', () => {
    expect(parseStack(undefined)).toBeUndefined();
    expect(parseStack('Error: boom')).toBeUndefined();
  });
});

describe('firstFrame and errorFingerprint', () => {
  const stack = 'Error: x\n    at render (https://shop.example/app.js?v=7:10:20)\n    at main (https://shop.example/app.js:30:5)';

  it('keeps the first frame without its query string', () => {
    expect(firstFrame(stack)).toBe('at render (https://shop.example/app.js:10:20)');
    expect(firstFrame(null)).toBe('');
  });

  it('fingerprints ignore digits in the message', () => {
    expect(errorFingerprint('Row 17 is missing', stack)).toBe(errorFingerprint('Row 18 is missing', stack));
    expect(errorFingerprint('Row 17 is missing', stack)).toMatch(/^[0-9a-f]{16}$/);
  });
});
