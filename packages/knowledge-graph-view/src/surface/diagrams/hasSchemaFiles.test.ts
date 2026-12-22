import { describe, expect, it } from 'vitest';
import { surfaceFixture } from '../../testing';
import { CAMERAS } from '../cameras';
import type { SurfaceEnv } from '../registry';
import { hasSchemaFiles } from './useDiagramSchema';

const graph = surfaceFixture();
const withSchema = { ...graph, nodes: [...graph.nodes, { ...graph.nodes.find((n) => n.kind === 'file')!, ref: 'src:sys::db/schema.sql' as const, label: 'db/schema.sql' }] };
const env: SurfaceEnv = { webgl: true, reducedMotion: false, hasLines: true, compact: false };

describe('hasSchemaFiles', () => {
    it('is true only when the graph holds a schema file (SQL, Prisma, a schema module)', () => {
        expect(hasSchemaFiles(graph)).toBe(false);
        expect(hasSchemaFiles(withSchema)).toBe(true);
    });

    it('regression: gates the Data camera, so with no schema it is not offered (the Views menu says why)', () => {
        const data = CAMERAS.find((c) => c.id === 'data')!;
        expect(data.available(graph, env)).toBe(false);
        expect(data.available(withSchema, env)).toBe(true);
    });
});
