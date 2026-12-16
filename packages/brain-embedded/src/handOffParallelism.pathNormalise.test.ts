import { describe, expect, it } from 'vitest';
import { planScopeClash, type ScopedTask } from './handOffParallelism';

const t = (title: string, ...paths: string[]): ScopedTask => ({ title, paths });

describe('handOffParallelism path normalisation (shared toPosixPath)', () => {
  it('regression: a backslash path clashes with the same path written with forward slashes', () => {
    const clash = planScopeClash([t('a', 'src\\surface'), t('b', 'src/surface/style')]);
    expect(clash).not.toBeNull();
  });

  it('regression: disjoint backslash paths still run side by side', () => {
    expect(planScopeClash([t('a', 'src\\surface'), t('b', 'src\\other')])).toBeNull();
  });
});
