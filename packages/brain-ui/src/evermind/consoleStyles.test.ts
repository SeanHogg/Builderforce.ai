import { describe, expect, it } from 'vitest';
import { C, dangerBtn, secondaryBtn } from './consoleStyles';

describe('outlined console buttons', () => {
  it('regression: the secondary and danger buttons keep their borders, colours and disabled look', () => {
    expect(secondaryBtn(false)).toMatchObject({ border: `1px solid ${C.border}`, color: C.text, cursor: 'pointer', opacity: 1, background: 'transparent' });
    expect(secondaryBtn(true)).toMatchObject({ border: `1px solid ${C.border}`, color: C.text2, cursor: 'not-allowed', opacity: 0.7 });
    expect(dangerBtn(false)).toMatchObject({ border: `1px solid ${C.danger}`, color: C.danger, cursor: 'pointer', opacity: 1 });
    expect(dangerBtn(true)).toMatchObject({ border: `1px solid ${C.border}`, color: C.text2, cursor: 'not-allowed', opacity: 0.7 });
  });
});
