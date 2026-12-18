import { describe, expect, it } from 'vitest';
import { ApiTransportError } from '@/lib/errors/transportFailure';
import { pathFreeError } from './workspaceFileFailure';

describe('pathFreeError', () => {
  it('keeps only the error name, dropping a message that carries the user path', () => {
    const original = new TypeError('File not found: clients/acme-private/plan.md');
    const cleaned = pathFreeError(original) as Error;

    expect(cleaned).toBeInstanceOf(Error);
    expect(cleaned).not.toBe(original);
    expect(cleaned.name).toBe('TypeError');
    expect(cleaned.message).toBe('TypeError');
    expect(`${cleaned.message} ${cleaned.stack ?? ''}`).not.toContain('acme');
  });

  it('reduces a non-Error throw to a generic error with no content', () => {
    const cleaned = pathFreeError('File not found: clients/acme-private/plan.md') as Error;

    expect(cleaned.name).toBe('Error');
    expect(cleaned.message).toBe('Error');
  });

  it('passes a transport failure through untouched, so the reporter still recognises and skips it', () => {
    const transport = new ApiTransportError('offline', 'https://api.example.test/files', 'GET');

    expect(pathFreeError(transport)).toBe(transport);
  });
});
