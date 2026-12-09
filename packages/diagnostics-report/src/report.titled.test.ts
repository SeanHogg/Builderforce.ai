import { describe, expect, it } from 'vitest';
import { diagnosticsSection, type TitledDiagnosticsSection } from './index';

describe('diagnosticsSection', () => {
  it('regression: builds a titled section, so it can be handed to a consumer that requires a title', () => {
    const section: TitledDiagnosticsSection = diagnosticsSection('security', 'Security (0)', [], '(none)');
    const title: string = section.title;
    expect(title).toBe('Security (0)');
    expect(section.lines).toEqual(['(none)']);
  });
});
