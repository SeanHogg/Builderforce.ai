import { describe, expect, it } from 'vitest';
import { errorResponseBody } from './errorResponse';
import { statusOf, StatusError } from '../../domain/shared/errors';
import { ArtifactNotFoundError } from '../../application/artifacts/artifactStore';
import { SsoError } from '../../application/auth/enterpriseSso';
import { LtiAdminError } from '../../application/lti/ltiRegistrationAdmin';
import { WebSurfaceError } from '../../application/marketing/webSurfaceValidation';
import { SignatureError } from '../../application/signature/signatureEngine';
import { PasskeyError } from '../../application/auth/PasskeyService';
import { ChannelError } from '../../application/agentHost/agentHostChannels';
import { BookingError } from '../../application/commerce/bookingTypes';
import { EntityError } from '../../application/domains/EntityService';

/**
 * The lti / sso / webSurface / signature route files used to wrap every handler in a
 * per-file `handle` that caught these errors and answered `{ error: message }` at
 * `error.status`. They now extend StatusError and reach `app.onError`; a 4xx must
 * answer exactly what the wrapper did.
 */
describe('domain errors answer through the canonical error path', () => {
  const cases: Array<[string, Error & { status: number }, number]> = [
    ['LtiAdminError', new LtiAdminError('Registration not found.', 404), 404],
    ['SsoError', new SsoError('That address has no connection.', 422), 422],
    ['WebSurfaceError', new WebSurfaceError('That is not a page id.', 400), 400],
    ['WebSurfaceError conflict', new WebSurfaceError('Slug taken.', 409), 409],
    ['SignatureError', new SignatureError('Already signed.', 409), 409],
    ['PasskeyError', new PasskeyError('Passkey not found.', 404), 404],
    ['PasskeyError default', new PasskeyError('Bad assertion.'), 400],
    ['PasskeyError unauthorized', new PasskeyError('Not allowed.', 401), 401],
    ['ChannelError', new ChannelError('No such channel.', 404), 404],
    ['ChannelError default', new ChannelError('Bad channel.'), 400],
    ['BookingError', new BookingError('Slot taken.', 409), 409],
    ['EntityError', new EntityError(403, 'thing is read-only'), 403],
  ];

  for (const [name, error, status] of cases) {
    it(`regression: ${name} keeps its status and { error: message } body`, () => {
      expect(error).toBeInstanceOf(StatusError);
      expect(error.status).toBe(status);
      expect(statusOf(error)).toBe(status);
      expect(errorResponseBody(error)).toEqual({ status, body: { error: error.message } });
    });
  }

  it('regression: WebSurfaceError defaults to 400', () => {
    expect(new WebSurfaceError('bad').status).toBe(400);
  });

  it('regression: ArtifactNotFoundError answers 404 with its message', () => {
    const error = new ArtifactNotFoundError();
    expect(statusOf(error)).toBe(404);
    expect(errorResponseBody(error)).toEqual({ status: 404, body: { error: 'The stored file could not be found.' } });
    expect(errorResponseBody(new ArtifactNotFoundError('gone')).body).toEqual({ error: 'gone' });
  });

  it('regression: a 5xx from these errors keeps its caller-facing message and gains the reference', () => {
    const { status, body } = errorResponseBody(new SsoError('Provider unreachable.', 502), 'abc123');
    expect(status).toBe(502);
    expect(body.error).toBe('Provider unreachable. Reference: abc123');
    expect(body.errorId).toBe('abc123');
  });
});
