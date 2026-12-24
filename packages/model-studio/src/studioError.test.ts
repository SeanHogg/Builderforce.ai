import { describe, expect, it } from 'vitest';
import { STUDIO_ERROR_CODES, StudioError, isStudioErrorCode, studioErrorFrom } from './studioError';
import { studioErrorText } from './host/ModelStudioHost';

describe('StudioError', () => {
  it('carries its code and detail, and a machine-readable message', () => {
    const plain = new StudioError('noTrainingText');
    expect(plain).toBeInstanceOf(Error);
    expect(plain.code).toBe('noTrainingText');
    expect(plain.detail).toBeUndefined();
    expect(plain.message).toBe('noTrainingText');

    const withDetail = new StudioError('artifactDownloadFailed', 502);
    expect(withDetail.detail).toBe(502);
    expect(withDetail.message).toBe('artifactDownloadFailed (502)');
  });

  it('knows its codes', () => {
    for (const code of STUDIO_ERROR_CODES) expect(isStudioErrorCode(code)).toBe(true);
    expect(isStudioErrorCode('nope')).toBe(false);
    expect(isStudioErrorCode(undefined)).toBe(false);
  });
});

describe('studioErrorFrom', () => {
  it('rebuilds a StudioError from a known code', () => {
    const error = studioErrorFrom({ message: 'No training text available.', code: 'noTrainingText' });
    expect(error).toBeInstanceOf(StudioError);
    expect((error as StudioError).code).toBe('noTrainingText');
  });

  it('falls back to a plain Error of the message for an unknown or missing code', () => {
    for (const code of [undefined, 'unknown']) {
      const error = studioErrorFrom({ message: 'boom', code });
      expect(error).not.toBeInstanceOf(StudioError);
      expect(error.message).toBe('boom');
    }
  });
});

describe('studioErrorText', () => {
  const host = {
    t: (key: string, values?: Record<string, unknown>) => `${key}|${String(values?.detail ?? '')}`,
    errorText: (error: unknown) => `host:${error instanceof Error ? error.message : String(error)}`,
  };

  it('renders a StudioError through modelStudio.errors.<code> with its detail', () => {
    expect(studioErrorText(host)(new StudioError('trainingNotebookFailed', 422))).toBe('modelStudio.errors.trainingNotebookFailed|422');
    expect(studioErrorText(host)(new StudioError('noTrainingJob'))).toBe('modelStudio.errors.noTrainingJob|');
  });

  it('passes any other error to the host errorText', () => {
    expect(studioErrorText(host)(new Error('plain'))).toBe('host:plain');
  });
});
