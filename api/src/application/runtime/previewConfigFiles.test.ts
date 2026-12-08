import { describe, expect, it } from 'vitest';
import { PREVIEW_HOST } from '../../domain/shared/previewHosts';
import { PREVIEW_PUBLIC_ORIGIN as fromStep } from './previewDevServer';
import { PREVIEW_PUBLIC_ORIGIN, metroConfigFile, viteConfigFile } from './previewConfigFiles';

describe('previewConfigFiles', () => {
  it('previewDevServer re-exports the one public origin', () => {
    expect(fromStep).toBe(PREVIEW_PUBLIC_ORIGIN);
    expect(PREVIEW_PUBLIC_ORIGIN).toBe(`https://${PREVIEW_HOST}`);
  });

  it('the Vite override pins the port, trusts the preview host and dials HMR over wss on 443', () => {
    const file = viteConfigFile(4321);
    expect(file.path).toBe('vite.config.builderforce-preview.mjs');
    expect(file.contents).toContain('port: 4321');
    expect(file.contents).toContain(`allowedHosts: ['${PREVIEW_HOST}'`);
    expect(file.contents).toContain("protocol: 'wss'");
    expect(file.contents).toContain('clientPort: 443');
  });

  it('the Metro override carries the port and names the public origin', () => {
    const file = metroConfigFile(4321);
    expect(file.path).toBe('metro.config.builderforce-preview.js');
    expect(file.contents).toContain('port: 4321');
    expect(file.contents).toContain(PREVIEW_PUBLIC_ORIGIN);
  });
});
