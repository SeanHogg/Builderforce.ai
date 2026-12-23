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
            'src:r::api/app.ts#ThrottlerGuard', 'src:r::web/Shell.tsx#getDerivedStateFromError', 'src:r::api/probes.ts#readinessProbe', 'src:r::ops/jobs.ts#runBackup',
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

    it('regression: a role file (index/route/page/controller) is read with its folder: app/api/health/route.ts, routes/health/index.ts', () => {
        expect(capabilityWords('src:r::app/api/health/route.ts')).toBe('health-route');
        expect(missingCapabilities(['src:r::app/api/health/route.ts'])).not.toContain('health');
        expect(missingCapabilities(['src:r::api/routes/health/index.ts'])).not.toContain('health');
        // A role file in an unrelated folder is no capability.
        expect(missingCapabilities(['src:r::app/api/orders/route.ts', 'src:r::web/index.ts'])).toEqual(ALL);
    });

    it('regression: health with a role suffix or a check/get verb counts (health.controller.ts, HealthController, healthRouter, checkHealth, getHealth, readinessProbe)', () => {
        for (const name of [
            'src:r::api/health.controller.ts', 'src:r::api/app.ts#HealthController', 'src:r::api/app.ts#healthRouter',
            'src:r::api/app.ts#checkHealth', 'src:r::api/app.ts#getHealth', 'src:r::api/app.ts#readinessProbe', 'src:r::api/app.ts#healthStatus',
        ]) expect(missingCapabilities([name]), name).not.toContain('health');
        // …but another word after it is still not a health check.
        expect(missingCapabilities(['src:r::web/app.ts#getHealthBar'])).toContain('health');
    });

    it('regression: Next.js app/…/error.tsx and global-error.tsx are error boundaries; a plain error.ts helper is not', () => {
        expect(missingCapabilities(['src:r::web/app/error.tsx'])).not.toContain('error');
        expect(missingCapabilities(['src:r::web/app/global-error.tsx'])).not.toContain('error');
        expect(missingCapabilities(['src:r::web/app/(shop)/cart/error.tsx'])).not.toContain('error');
        expect(missingCapabilities(['src:r::lib/error.ts', 'src:r::web/components/error.tsx'])).toContain('error');
    });

    it('regression: reads every source language the view\'s ONE file classifier knows, plus SQL (sh, sql, vue, svelte, astro)', () => {
        expect(missingCapabilities(['src:r::ops/backup.sh'])).not.toContain('backup');
        expect(missingCapabilities(['src:r::ops/backup.sql'])).not.toContain('backup');
        expect(missingCapabilities(['src:r::web/ErrorBoundary.vue'])).not.toContain('error');
        expect(missingCapabilities(['src:r::web/ErrorBoundary.svelte'])).not.toContain('error');
        expect(missingCapabilities(['src:r::web/ErrorBoundary.astro'])).not.toContain('error');
        // Config and data are not source.
        expect(missingCapabilities(['src:r::ops/backup.yaml', 'src:r::ops/backup.json'])).toContain('backup');
    });

    it('regression: a bare throttle helper (utils/throttle.ts) is not rate limiting; a throttler or throttle guard is', () => {
        expect(missingCapabilities(['src:r::web/utils/throttle.ts', 'src:r::web/utils.ts#throttle'])).toContain('rate');
        expect(missingCapabilities(['src:r::api/guards/throttle-guard.ts'])).not.toContain('rate');
        expect(missingCapabilities(['src:r::api/app.ts#ThrottlerModule'])).not.toContain('rate');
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
