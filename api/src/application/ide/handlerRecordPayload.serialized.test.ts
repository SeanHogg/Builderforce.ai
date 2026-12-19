import { expect, it } from 'vitest';
import { handlerRecordPayload } from './handlerRecordPayload';
import { MAX_VALUE_LENGTH, sanitizeSubmission } from './siteData';

it('regression: converted reads redact nested email fields in serialized submissions', () => {
  const submitted = sanitizeSubmission({
    profile: { name: 'Sam', contactEmail: 'private@example.org' },
    list: [{ 'billing-e-mail': 'private@example.org', active: true }],
    title: '[draft] example',
    truncated: { email: 'private@example.org', padding: 'a'.repeat(MAX_VALUE_LENGTH) },
  });
  if (!submitted.ok) throw new Error(submitted.error);
  expect(handlerRecordPayload(submitted.payload, true, MAX_VALUE_LENGTH)).toEqual({
    profile: '{"name":"Sam"}',
    list: '[{"active":true}]',
    title: '[draft] example',
    truncated: null,
  });
  expect(handlerRecordPayload(submitted.payload, false)).toEqual(submitted.payload);
  expect(submitted.payload.profile).toContain('private@example.org');
});
