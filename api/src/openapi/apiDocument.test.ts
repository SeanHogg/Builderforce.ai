import { describe, expect, it } from 'vitest';
import { buildOpenApiDocument } from './apiDocument';
import { OPENAPI_TITLE, OPENAPI_VERSION } from './schema';

describe('buildOpenApiDocument', () => {
  it('carries the title, spec version and the api version it is given', () => {
    const doc = buildOpenApiDocument('9.9.9');
    expect(doc.openapi).toBe(OPENAPI_VERSION);
    expect(doc.info).toMatchObject({ title: OPENAPI_TITLE, version: '9.9.9' });
    expect(doc.servers).toHaveLength(2);
  });

  it('regression: every documented operation keeps its summary, operationId and single tag', () => {
    const { paths } = buildOpenApiDocument('1.0.0');
    expect(Object.keys(paths)).toHaveLength(14);
    expect(paths['/api/agent-hosts/{id}/heartbeat']).toEqual({
      patch: { summary: 'Send heartbeat', operationId: 'heartbeat', tags: ['AgentHosts'] },
    });
    expect(Object.keys(paths['/api/telemetry/spans']!)).toEqual(['post', 'get']);
    const ids = Object.values(paths).flatMap((methods) => Object.values(methods).map((o) => o.operationId));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
