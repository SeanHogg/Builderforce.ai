import { describe, expect, it } from 'vitest';
import { ServiceUnavailableError } from '../../domain/shared/errors';
import { fakeDocumentsPort } from './fakeDocumentsPort.test-util';
import { requestDocuments } from './requestDocuments';

describe('requestDocuments', () => {
  it('returns the port the request published', () => {
    const port = fakeDocumentsPort();
    expect(requestDocuments({ get: () => port })).toBe(port);
  });

  it('refuses, as a service outage, when no port was published', () => {
    expect(() => requestDocuments({ get: () => undefined })).toThrow(ServiceUnavailableError);
  });
});
