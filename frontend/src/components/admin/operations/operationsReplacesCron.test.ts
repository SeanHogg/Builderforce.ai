import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ADMIN_GROUP_META, resolveAdminRoute } from '@/lib/adminGroups';

const src = (relative: string) => resolve(__dirname, '../../..', relative);

describe('regression: the Operations page replaced the CronPanel', () => {
  it('CronPanel is gone from the admin registry and from disk', () => {
    const page = readFileSync(src('app/admin/page.tsx'), 'utf8');
    expect(page).not.toMatch(/CronPanel/);
    expect(page).toMatch(/operations: OperationsPanel/);
    expect(existsSync(src('components/admin/panels/CronPanel.tsx'))).toBe(false);
  });

  it('the admin nav offers Operations and no cron sub-view', () => {
    const subKeys = ADMIN_GROUP_META.flatMap((g) => g.subs.map((s) => s.subKey));
    expect(subKeys).toContain('operations');
    expect(subKeys).not.toContain('cron');
  });

  it('an old ?sub=cron bookmark lands on Operations', () => {
    expect(resolveAdminRoute('', 'cron').sub.subKey).toBe('operations');
  });
});

describe('regression: every schedule editor carries the shared manual-processing note', () => {
  const EDITORS = [
    'components/reports/ReportScheduleForm.tsx',
    'components/reliability/MonitoringSections.tsx',
    'components/creation-canvas/CanvasSocialPanel.tsx',
    'components/freelance/JobAlertsPanel.tsx',
    'domains/workflow/presentation/StepConfigForm.tsx',
    'components/growth/CampaignsSection.tsx',
    'components/billing/CollectionsWorklist.tsx',
  ];

  it.each(EDITORS)('%s renders <ManualScheduleNote />', (file) => {
    const text = readFileSync(src(file), 'utf8');
    expect(text).toMatch(/ManualScheduleNote/);
    expect(text).toMatch(/<ManualScheduleNote/);
  });
});
