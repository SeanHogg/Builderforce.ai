/** `checkoutReturnUrls` now validates `returnPath` with the shared same-origin guard. */
import { describe, expect, it } from 'vitest';
import { checkoutReturnUrls, InvalidReturnPathError } from './checkoutReturn';

const BASE = 'https://app.example.com/some/page';

describe('checkoutReturnUrls', () => {
  it.each(['/a\u007fb', '/\t/evil.example.com', '/https://evil.example.com'])(
    'regression: refuses %j',
    (bad) => {
      expect(() => checkoutReturnUrls(BASE, bad)).toThrow(InvalidReturnPathError);
    },
  );

  it('regression: a return path whose query carries an absolute URL still checks out on this origin', () => {
    const { successUrl, cancelUrl } = checkoutReturnUrls(BASE, '/board?src=https://x.com/a');
    expect(new URL(successUrl).origin).toBe('https://app.example.com');
    expect(new URL(successUrl).pathname).toBe('/board');
    expect(new URL(successUrl).searchParams.get('src')).toBe('https://x.com/a');
    expect(new URL(cancelUrl).searchParams.get('checkout')).toBe('cancelled');
  });
});
