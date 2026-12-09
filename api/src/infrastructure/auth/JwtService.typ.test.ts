/**
 * AUTH-G023: deny by default. A `typ` claim marks an opaque capability token; the
 * session/web verifiers refuse it, only the opaque verifier accepts it.
 */
import { describe, expect, it } from 'vitest';
import { signOpaqueJwt, verifyJwt, verifyOpaqueJwt, verifyWebJwt, TYP_REFUSED_MESSAGE } from './JwtService';

const SECRET = 'test-secret';
const claims = () => {
  const iat = Math.floor(Date.now() / 1000);
  return { sub: 'u1', tid: 7, email: 'a@b.c', username: 'a', iat, exp: iat + 600 };
};

describe('typed capability tokens are refused by the session verifiers', () => {
  it('regression: verifyJwt refuses a token carrying typ', async () => {
    const token = await signOpaqueJwt({ ...claims(), typ: 'qa-runner' }, SECRET);
    await expect(verifyJwt(token, SECRET)).rejects.toThrow(TYP_REFUSED_MESSAGE);
  });

  it('regression: verifyWebJwt refuses a token carrying typ, including on renewal', async () => {
    const token = await signOpaqueJwt({ ...claims(), typ: 'qa-runner' }, SECRET);
    await expect(verifyWebJwt(token, SECRET)).rejects.toThrow(TYP_REFUSED_MESSAGE);
    await expect(verifyWebJwt(token, SECRET, { ignoreExpiry: true })).rejects.toThrow(TYP_REFUSED_MESSAGE);
  });

  it('verifyOpaqueJwt accepts a typ-bearing token; a token without typ still verifies everywhere', async () => {
    const typed = await signOpaqueJwt({ ...claims(), typ: 'qa-runner' }, SECRET);
    await expect(verifyOpaqueJwt(typed, SECRET)).resolves.toMatchObject({ typ: 'qa-runner' });
    const plain = await signOpaqueJwt(claims(), SECRET);
    await expect(verifyJwt(plain, SECRET)).resolves.toMatchObject({ sub: 'u1' });
  });
});
