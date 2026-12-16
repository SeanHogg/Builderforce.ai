import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const readJson = (p: string) => JSON.parse(readFileSync(path.join(__dirname, p), 'utf8'));

describe('@seanhogg/builderforce-mcp source package link', () => {
  it('regression: frontend declares a workspace dependency matching the source package and its SDK dependency', () => {
    const frontend = readJson('../../package.json');
    const spec: string = frontend.dependencies['@seanhogg/builderforce-mcp'];
    // regression: single root pnpm workspace (2026-12-16)
    expect(spec).toBe('workspace:*');
    const pkg = readJson('../../../packages/builderforce-mcp/package.json');
    expect(pkg.name).toBe('@seanhogg/builderforce-mcp');
    expect(pkg.dependencies).toHaveProperty('@modelcontextprotocol/sdk');
  });
});
