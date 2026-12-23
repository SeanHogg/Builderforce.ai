import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isRelayDidNotStart } from './relayDiagnosis';

/**
 * `@seanhogg/builderforce-webcontainers` exports no error code for a relay that never reported ready —
 * `dist/transport.js` throws a plain Error with a template message. `relayDiagnosis` matches that wording,
 * so this reads it from the INSTALLED package: a reworded release fails here, not silently in a user's run.
 */
const TRANSPORT = fileURLToPath(new URL('../../../node_modules/@seanhogg/builderforce-webcontainers/dist/transport.js', import.meta.url));

describe('the runtime\'s relay wording', () => {
  it('regression: the installed package\'s "did not start" message is recognised', () => {
    const source = readFileSync(TRANSPORT, 'utf8');
    const template = /`([^`]*preview relay[^`]*did not start[^`]*)`/i.exec(source)?.[1];
    expect(template, 'transport.js no longer has a "preview relay … did not start" message').toBeDefined();
    const message = template!.replace(/\$\{[^}]*\}/g, 'https://preview.builderforce.ai');
    expect(isRelayDidNotStart(message)).toBe(true);
  });
});
