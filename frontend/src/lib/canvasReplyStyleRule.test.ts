import { describe, expect, it } from 'vitest';
import { canvasSystemMessages, promptNamedTools } from './canvasAiSystemPrompt';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LAUNCH_TEAM_NEXT } from './workforce/workforceFlow';
import { MISSING_PATHS_NEXT } from './canvasBuildReads';
import { undeclaredDependenciesNext } from './canvasBuildContext';
import { AGENT_BUILD_NEXT } from './canvasCreateBuild';
import { RUN_NEXT } from './canvasAgentTeamTool';
import { AGENT_TEAM_MODEL_NOTE, INTERNAL_STEP_SUFFIX, REPLY_STYLE_RULE, STARTER_FILES_NEXT, manifestInvalidError } from './canvasReplyStyleRule';

const IDENTIFIER = /\b(?:canvas|builtin)_[a-z0-9_]+\b/;

describe('the Brain talks about its work in plain words', () => {
  it('regression: the canvas system prompt forbids naming tools and inventing an agent model', () => {
    const messages = canvasSystemMessages({ prompt: 'create an agent workforce', canvasSnapshot: '{}', persistence: 'local', memoryBlock: '' });
    const contents = messages.map((message) => String(message.content));
    expect(contents).toContain(REPLY_STYLE_RULE);
    expect(REPLY_STYLE_RULE).toMatch(/Never name a tool/);
    expect(REPLY_STYLE_RULE).toMatch(/workspace's default model/);
  });

  it('the rule itself names no tool, so it never adds a tool the turn must be given', () => {
    expect(REPLY_STYLE_RULE).not.toMatch(IDENTIFIER);
    expect(promptNamedTools([{ role: 'system', content: REPLY_STYLE_RULE }]).size).toBe(0);
  });

  it('regression: tool-result texts the model may repeat carry no tool identifiers', () => {
    for (const text of [AGENT_TEAM_MODEL_NOTE, STARTER_FILES_NEXT, manifestInvalidError('builderforce.json')]) {
      expect(text).not.toMatch(IDENTIFIER);
    }
  });

  it('regression: every `next` string that names an internal step ends with the silent-step suffix', () => {
    for (const text of [LAUNCH_TEAM_NEXT, AGENT_BUILD_NEXT, ...Object.values(RUN_NEXT), MISSING_PATHS_NEXT, undeclaredDependenciesNext(['left-pad'])]) {
      expect(text.endsWith(INTERNAL_STEP_SUFFIX), text).toBe(true);
    }
    expect(INTERNAL_STEP_SUFFIX).not.toMatch(IDENTIFIER);
  });

  it('regression: no `next` string in lib/canvas*.ts or lib/workforce/*.ts names an internal step without the silent-step suffix', () => {
    const sourceFiles = [
      ...readdirSync(__dirname).filter((file) => /^canvas.*\.ts$/.test(file) && !/\.test\.ts$/.test(file)),
      ...readdirSync(join(__dirname, 'workforce')).filter((file) => /\.ts$/.test(file) && !/\.test\.ts$/.test(file)).map((file) => `workforce/${file}`),
    ];
    // A `next:` field or a `*_NEXT` / `*Next` declaration whose string literal names a tool or runtime call.
    const declaration = /(?:\bnext:|\b\w*(?:_NEXT|Next)\b[^=\n]*=)\s*(?:\([^)]*\)[^=\n]*=>\s*)?(`[^`]*`|'(?:[^'\\\n]|\\.)*'|"[^"\n]*")([^\n]*)/g;
    const offenders: string[] = [];
    let scanned = 0;
    for (const file of sourceFiles) {
      const source = readFileSync(join(__dirname, file), 'utf8');
      for (const match of source.matchAll(declaration)) {
        const literal = match[1];
        if (!/canvas_|runtime\.|workspace_application_/.test(literal)) continue;
        scanned += 1;
        if (!/INTERNAL_STEP_SUFFIX|NEXT\}/.test(literal + match[2])) offenders.push(`${file}: ${literal.slice(0, 80)}`);
      }
    }
    expect(scanned).toBeGreaterThan(0);
    expect(offenders).toEqual([]);
  });

  it('regression: the team result states the agents use the default model, and names no invented model', () => {
    expect(AGENT_TEAM_MODEL_NOTE).toMatch(/workspace's default model/);
    expect(AGENT_TEAM_MODEL_NOTE).not.toMatch(/gpt-4o/i);
  });
});
