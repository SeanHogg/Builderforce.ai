// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { defaultIsTypingTarget } from './isTypingTarget';

describe('defaultIsTypingTarget', () => {
  it('is true for an input, a textarea, a select and a contenteditable element', () => {
    expect(defaultIsTypingTarget(document.createElement('input'))).toBe(true);
    expect(defaultIsTypingTarget(document.createElement('select'))).toBe(true);
    expect(defaultIsTypingTarget(document.createElement('textarea'))).toBe(true);
    const editable = document.createElement('div');
    // jsdom does not implement `isContentEditable`, so state what the browser would report.
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(defaultIsTypingTarget(editable)).toBe(true);
  });

  it('is false for a plain div and for no target', () => {
    expect(defaultIsTypingTarget(document.createElement('div'))).toBe(false);
    expect(defaultIsTypingTarget(null)).toBe(false);
  });
});
