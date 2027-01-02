// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

const looked = vi.hoisted(() => vi.fn());
vi.mock('next-intl', () => ({
  useTranslations: () => Object.assign((key: string) => { looked(key); return key; }, { raw: (key: string) => { looked(key); return key; } }),
}));

import { useModelFileJudge } from './useModelFileJudge';

it('regression: looks up no words until a file is refused, and then gives the import page\'s', () => {
  const { result } = renderHook(useModelFileJudge);
  expect(looked).not.toHaveBeenCalled();
  expect(result.current.problem({ code: 'too-large', detail: {} })).toBe('design.refusal.too-large');
  expect(result.current.problem(new Error('gone'))).toBeNull();
});
