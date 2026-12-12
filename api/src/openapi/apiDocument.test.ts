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
    expect(Object.keys(paths)).toHaveLength(15);
    expect(paths['/api/agent-hosts/{id}/heartbeat']).toEqual({
      patch: { summary: 'Send heartbeat', operationId: 'heartbeat', tags: ['AgentHosts'] },
    });
    expect(Object.keys(paths['/api/telemetry/spans']!)).toEqual(['post', 'get']);
    const ids = Object.values(paths).flatMap((methods) => Object.values(methods).map((o) => o.operationId));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('documents the agent-scoped team memory: POST agentRef and GET /recall with agentRef, q and limit', () => {
    const { paths } = buildOpenApiDocument('1.0.0');
    const post = paths['/api/teams/memory']!.post!;
    expect(Object.keys(post.requestBody!.content['application/json'].schema.properties as object)).toContain('agentRef');
    const recall = paths['/api/teams/memory/recall']!.get!;
    expect(recall.operationId).toBe('recallAgentMemory');
    expect(recall.parameters!.map((p) => [p.name, p.required])).toEqual([['agentRef', true], ['q', true], ['limit', false]]);
  });
});
