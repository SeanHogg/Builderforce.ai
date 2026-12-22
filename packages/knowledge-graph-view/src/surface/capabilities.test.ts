/** The fundamentals checklist behind "What am I missing?" (the mockup's `GHOSTS`, M:2054-2059). */
import { describe, expect, it } from 'vitest';
import { CAPABILITIES, capabilityDef, capabilityTarget, capabilityWords, missingCapabilities } from './capabilities';

const ALL = ['health', 'rate', 'error', 'backup'];

describe('missingCapabilities', () => {
    it('is the mockup\'s four fundamentals, all missing from an app that names none of them', () => {
        expect(CAPABILITIES.map((c) => c.id)).toEqual(ALL);
        expect(missingCapabilities(['src:r::api/orders/service.ts', 'Cart'])).toEqual(ALL);
        expect(missingCapabilities([])).toEqual(ALL);
    });

    it('counts a capability present when a source file names it, whatever the casing or separator', () => {
        expect(missingCapabilities(['src:r::api/routes/healthz.ts'])).toEqual(['rate', 'error', 'backup']);
        expect(missingCapabilities(['src:r::api/middleware/rate-limit.ts', 'src:r::web/ErrorBoundary.tsx'])).toEqual(['health', 'backup']);
        expect(missingCapabilities(['src:r::api/routes/health.ts', 'src:r::ops/nightlyBackup.ts'])).toEqual(['rate', 'error']);
    });

    it('regression: counts a capability a SYMBOL names inside a file that does not (healthCheck() in routes.ts)', () => {
        expect(missingCapabilities(['src:r::api/routes.ts'])).toContain('health');
        expect(missingCapabilities(['src:r::api/routes.ts', 'src:r::api/routes.ts#healthCheck'])).not.toContain('health');
        expect(missingCapabilities([
            'src:r::api/app.ts#createThrottle', 'src:r::web/Shell.tsx#getDerivedStateFromError', 'src:r::api/probes.ts#readinessProbe', 'src:r::ops/jobs.ts#runBackup',
        ])).toEqual([]);
    });

    it('regression: a word inside another word is not the capability (healthcare/, HealthBar.tsx, accelerate)', () => {
        expect(missingCapabilities(['src:r::api/healthcare/patients.ts', 'src:r::web/healthcare.ts'])).toContain('health');
        expect(missingCapabilities(['src:r::web/components/HealthBar.tsx', 'src:r::web/HealthBar.tsx#HealthBar'])).toContain('health');
        expect(missingCapabilities(['src:r::lib/errors.ts', 'generateReport', 'src:r::api/accelerate.ts'])).toEqual(ALL);
    });

    it('regression: a doc or a note about a capability does not count (docs/backup-notes.md)', () => {
        expect(missingCapabilities(['src:r::docs/backup-notes.md', 'src:r::notes/health-check.md', 'src:r::docs/ratelimit.ts'])).toEqual(ALL);
    });

    it('regression: a test of a capability does not count (rate-limit.test.ts, __tests__/healthCheck.ts)', () => {
        expect(missingCapabilities([
            'src:r::api/rate-limit.test.ts', 'src:r::api/__tests__/healthCheck.ts', 'src:r::web/ErrorBoundary.spec.tsx', 'src:r::api/db.test.ts#backup',
        ])).toEqual(ALL);
    });

    it('reads names as words', () => {
        expect(capabilityWords('src:r::api/middleware/rateLimiter.ts')).toBe('rate-limiter');
        expect(capabilityWords('src:r::web/App.tsx#ErrorBoundary')).toBe('error-boundary');
        expect(capabilityWords('src:r::README.md')).toBeNull();
    });
});

describe('capabilityTarget', () => {
    it('targets the file each would go in, best match first (the mockup\'s server, router, layout and db), or none', () => {
        const paths = ['api/src/index.ts', 'api/src/server.ts', 'api/src/router.ts', 'frontend/src/app/layout.tsx', 'api/src/db.ts'];
        expect(capabilityTarget('health', paths)).toBe('api/src/server.ts');
        expect(capabilityTarget('health', ['api/src/index.ts'])).toBe('api/src/index.ts');
        expect(capabilityTarget('rate', paths)).toBe('api/src/router.ts');
        expect(capabilityTarget('error', paths)).toBe('frontend/src/app/layout.tsx');
        expect(capabilityTarget('backup', paths)).toBe('api/src/db.ts');
        expect(capabilityTarget('error', ['api/src/layout.ts', 'docs/readme.md'])).toBeNull();
        expect(capabilityDef('health').line).toContain("'/health'");
    });

    it('regression: prefers the shallowest match (the entry index.ts, not a nested one) and never a test file', () => {
        const paths = ['api/src/utils/strings/index.ts', 'api/src/index.ts', 'web/components/index.ts'];
        expect(capabilityTarget('health', paths)).toBe('api/src/index.ts');
        expect(capabilityTarget('health', ['api/src/server.test.ts', 'api/src/deep/nested/main.ts'])).toBe('api/src/deep/nested/main.ts');
    });
});
