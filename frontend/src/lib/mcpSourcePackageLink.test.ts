import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const readJson = (p: string) => JSON.parse(readFileSync(path.join(__dirname, p), 'utf8'));

describe('@seanhogg/builderforce-mcp source package link', () => {
  it('regression: frontend declares a link: dependency matching the source package and its SDK dependency', () => {
    const frontend = readJson('../../package.json');
    const link: string = frontend.dependencies['@seanhogg/builderforce-mcp'];
    expect(link).toBe('link:../packages/builderforce-mcp');
    const pkg = readJson(`../../${link.slice('link:'.length)}/package.json`);
    expect(pkg.name).toBe('@seanhogg/builderforce-mcp');
    expect(pkg.dependencies).toHaveProperty('@modelcontextprotocol/sdk');
  });
});
