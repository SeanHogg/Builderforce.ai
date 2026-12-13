import { describe, expect, it } from 'vitest';
import { applyFieldAliases } from '@builderforce/creation-canvas-contract';
import { sanitizeCreationObjectPatch } from './creationObjectRegistry';
import { acceptedFieldsGuidance, droppedFieldsReport, droppedPatchKeys } from './creationPatchReport';
import { agentIsConfigured, resolveAgentStatus } from './agentStatus';

describe('applyFieldAliases', () => {
  it('folds role/bio into personality and skills into instructions', () => {
    const { fields, folded } = applyFieldAliases('agent', { role: 'SEO', bio: 'Curious', skills: ['audit', 'link-build'] });
    expect(fields).toEqual({ personality: 'SEO\n\nCurious', instructions: 'audit\nlink-build' });
    expect(folded).toMatchObject({ role: 'personality', skills: 'instructions' });
  });
  it('a declared field wins over its alias', () => {
    expect(applyFieldAliases('agent', { role: 'x', personality: 'real' }).fields.personality).toBe('real');
  });
  it('regression: an alias sent beside its declared field is reported as ignored, with the reason', () => {
    const { ignored } = applyFieldAliases('agent', { role: 'x', personality: 'real' });
    expect(ignored.role).toBe('role ignored: personality was also set');
    expect(droppedPatchKeys('agent', { role: 'x', personality: 'real' })).toEqual(['role']);
    expect(String(droppedFieldsReport('agent', { role: 'x', personality: 'real' }).warning)).toContain('role ignored: personality was also set');
  });
  it('regression: an empty alias is removed and NOT reported as dropped', () => {
    const { fields, ignored } = applyFieldAliases('agent', { role: '', skills: [], instructions: 'Do X' });
    expect(fields).toEqual({ instructions: 'Do X' });
    expect(ignored).toEqual({});
    expect(droppedPatchKeys('agent', { role: '', skills: [], instructions: 'Do X' })).toEqual([]);
  });
  it('leaves kinds without aliases untouched', () => {
    const input = { role: 'Contributor' };
    expect(applyFieldAliases('staff', input).fields).toBe(input);
  });
});

describe('regression: sanitizeCreationObjectPatch persists the agent alias shape', () => {
  it('keeps role/skills/bio as personality/instructions', () => {
    expect(sanitizeCreationObjectPatch('agent', { role: 'Writer', skills: 'draft', bio: 'Kind' })).toEqual({ personality: 'Writer\n\nKind', instructions: 'draft' });
  });
  it('does not change how staff keeps its own role field', () => {
    expect(sanitizeCreationObjectPatch('staff', { role: 'Lead' })).toMatchObject({ role: 'Lead' });
  });
});

describe('creationPatchReport', () => {
  it('names dropped keys, not folded aliases or accepted ones', () => {
    expect(droppedPatchKeys('agent', { role: 'x', instructions: 'y', colour: 'z', apiKey: 'k' })).toEqual(['colour', 'apiKey']);
    expect(droppedPatchKeys('agent', undefined)).toEqual([]);
  });
  it('reports nothing when nothing was dropped', () => {
    expect(droppedFieldsReport('agent', { instructions: 'y' })).toEqual({});
  });
  it('renders accepted fields and aliases for a description', () => {
    const text = acceptedFieldsGuidance(['agent', 'team']);
    expect(text).toContain('agent: ');
    expect(text).toContain('role→personality');
    expect(text).toContain('team: ');
  });
});

describe('resolveAgentStatus', () => {
  it('regression: a filled instructions or personality is not "Needs setup"', () => {
    expect(resolveAgentStatus({ kind: 'agent', status: 'Needs setup', instructions: 'Do X' })).toBe('Ready');
    expect(resolveAgentStatus({ kind: 'agent', status: 'Needs setup', personality: 'Calm' })).toBe('Ready');
  });
  it('regression: the derivation is two-way - an agent whose instructions were cleared reads Needs setup again', () => {
    const filled = { kind: 'agent', status: 'Ready', instructions: 'Do X' };
    expect(resolveAgentStatus(filled)).toBe('Ready');
    expect(resolveAgentStatus({ ...filled, instructions: '' })).toBe('Needs setup');
    expect(resolveAgentStatus({ kind: 'agent', status: '', personality: 'Calm' })).toBe('Ready');
  });
  it('stays "Needs setup" while empty and keeps chosen statuses and other kinds', () => {
    expect(resolveAgentStatus({ kind: 'agent', status: 'Needs setup', instructions: '  ', personality: '' })).toBe('Needs setup');
    expect(resolveAgentStatus({ kind: 'agent', status: 'Tested', instructions: 'Do X' })).toBe('Tested');
    expect(resolveAgentStatus({ kind: 'note', status: 'Needs setup', instructions: 'x' })).toBe('Needs setup');
    expect(agentIsConfigured({})).toBe(false);
  });
});
