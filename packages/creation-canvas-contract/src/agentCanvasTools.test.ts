import { describe, expect, it } from 'vitest';
import {
  CANVAS_AGENT_TOOLS,
  CANVAS_AGENT_TOOL_KEYS,
  CANVAS_AGENT_TOOL_PREFIX,
  canvasAgentToolBrief,
  canvasAgentToolFunctionName,
  canvasAgentToolOf,
  decideCanvasAgentToolCall,
  grantedCanvasAgentTools,
} from './agentCanvasTools.js';
import { CREATION_CANVAS_TOOLS } from './canvasTools.js';

/** Core `TOOL_KEY_PATTERN` (builderforce-webcontainers `capabilities/agents.ts`): a manifest tool key. */
const TOOL_KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;

describe('the canvas tools a manifest agent may be granted', () => {
  it('keys validate as manifest tool keys, are unique, and each runs a real canvas action', () => {
    const canvas = new Set<string>(CREATION_CANVAS_TOOLS);
    expect(new Set(CANVAS_AGENT_TOOL_KEYS).size).toBe(CANVAS_AGENT_TOOL_KEYS.length);
    expect(new Set(CANVAS_AGENT_TOOLS.map((tool) => tool.action)).size).toBe(CANVAS_AGENT_TOOLS.length);
    for (const tool of CANVAS_AGENT_TOOLS) {
      expect(tool.key).toMatch(TOOL_KEY_PATTERN);
      expect(tool.key.startsWith(CANVAS_AGENT_TOOL_PREFIX)).toBe(true);
      expect(canvas.has(tool.action)).toBe(true);
      expect(tool.description.length).toBeGreaterThan(20);
    }
  });

  it('covers add, update, connect and the room', () => {
    expect(CANVAS_AGENT_TOOL_KEYS).toEqual(expect.arrayContaining(['canvas.objects.add', 'canvas.objects.update', 'canvas.objects.connect', 'canvas.room.create']));
  });

  it('maps a key and its function name to the same spec', () => {
    expect(canvasAgentToolFunctionName('canvas.objects.add')).toBe('canvas_objects_add');
    expect(canvasAgentToolOf('canvas_objects_add')).toBe(canvasAgentToolOf('canvas.objects.add'));
    expect(canvasAgentToolOf('canvas_objects_add')?.action).toBe('canvas_add_object');
    expect(canvasAgentToolOf('bus.publish')).toBeUndefined();
  });

  it('grants only the keys an agent names, in catalog order', () => {
    expect(grantedCanvasAgentTools(['knowledge.search', 'canvas.objects.update', 'canvas.objects.add']).map((tool) => tool.key)).toEqual(['canvas.objects.add', 'canvas.objects.update']);
    expect(grantedCanvasAgentTools(undefined)).toEqual([]);
    expect(canvasAgentToolBrief(['canvas.objects.add'])).toContain('canvas_objects_add');
    expect(canvasAgentToolBrief(['bus.publish'])).toBe('');
  });
});

describe('decideCanvasAgentToolCall — the grant gate', () => {
  const content = { id: 'content', tools: ['knowledge.search', 'canvas.objects.add'] };

  it('allows a granted call by key or function name', () => {
    expect(decideCanvasAgentToolCall(content, 'canvas.objects.add')).toMatchObject({ allowed: true, tool: { action: 'canvas_add_object' } });
    expect(decideCanvasAgentToolCall(content, 'canvas_objects_add')).toMatchObject({ allowed: true });
  });

  it('refuses an ungranted call with a reason naming the grant to add', () => {
    const decision = decideCanvasAgentToolCall(content, 'canvas.objects.delete');
    expect(decision).toMatchObject({ allowed: false, code: 'not_granted' });
    if (!decision.allowed) expect(decision.reason).toContain('agents.content.tools');
  });

  it('refuses a name that is not a canvas tool, and a call before the grants are accepted', () => {
    expect(decideCanvasAgentToolCall(content, 'canvas_add_object')).toMatchObject({ allowed: false, code: 'not_canvas_tool' });
    expect(decideCanvasAgentToolCall(content, 'canvas.objects.add', false)).toMatchObject({ allowed: false, code: 'grants_pending' });
  });
});
