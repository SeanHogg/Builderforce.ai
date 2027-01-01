import '@/lib/academicObjects';
import '@/lib/specObjectSets';
import '@/lib/canvasKindSettings.outreach';
import '@/lib/canvasKindSettings.sales';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import de from '@/i18n/messages/de.json';
import en from '@/i18n/messages/en.json';
import es from '@/i18n/messages/es.json';
import fr from '@/i18n/messages/fr.json';
import zh from '@/i18n/messages/zh.json';
import { readPipelineModel } from '@/lib/canvasSalesPipeline';
import type { CreationNodeData } from '../types';
import { AnatomyFieldEditor, anatomyFieldEditor, anatomyFieldOf } from './AnatomyFieldEditor';

const mail = (over: Record<string, unknown> = {}) => ({ kind: 'emailCampaign', title: 'Spring', ...over }) as unknown as CreationNodeData;

describe('the editor of a part', () => {
  it('regression: a campaign\'s offer is written where its check says it is missing, through the card\'s one writer', () => {
    const onChange = vi.fn();
    const control = anatomyFieldOf(mail(), 'offer')!;
    expect(control.words).toBeDefined();
    render(<AnatomyFieldEditor data={mail()} label="Offer" control={control} onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('Offer'), { target: { value: '20% off' } });
    expect(onChange).toHaveBeenCalledWith({ offer: '20% off' });
  });

  it('regression: a list field is edited entry by entry, and a value that is not a plain list is left to the object\'s own editor', () => {
    const rubric = (levels: unknown) => ({ kind: 'rubric', title: 'Essay', levels }) as unknown as CreationNodeData;
    const onChange = vi.fn();
    render(<AnatomyFieldEditor data={rubric(['Fail', 'Pass'])} label="Levels" control={anatomyFieldOf(rubric(['Fail', 'Pass']), 'levels')!} onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue('Pass'), { target: { value: 'Credit' } });
    expect(onChange).toHaveBeenCalledWith({ levels: ['Fail', 'Credit'] });
    expect(anatomyFieldOf(rubric([{ name: 'Pass' }]), 'levels')).toBeNull();
  });

  const cells = (descriptors: string[]) => ({ columns: ['Fail', 'Pass'], rows: [{ label: 'Argument', cells: descriptors }] });
  it.each([
    ['a pipeline read from the CRM', { kind: 'salesPipeline', stages: ['new', 'won'] }, 'stages', { syncedAt: '2027-01-01T00:00:00.000Z' }],
    ['a pipeline whose cards name their stage', { kind: 'salesPipeline', stages: ['new', 'won'] }, 'stages', { cards: [{ id: '1', title: 'Acme', stage: 'won' }] }],
    ['an issued invoice, whose history the collections ladder writes', { kind: 'invoice', collection: [{ title: 'Called' }] }, 'collection', { issuedAt: '2026-12-01' }],
    ['a rubric with a criterion, which can have been marked against', { kind: 'rubric', levels: ['Fail', 'Pass'] }, 'levels', { criteria: cells(['', '']) }],
    ['a label set somebody has answered', { kind: 'labelSet', options: ['yes', 'no'] }, 'options', { labels: [{ sampleId: 's1', reviewer: 'a', answer: 'yes' }] }],
  ])('regression: %s shows that list and does not let it be changed; before that it can be', (_, data, name, taken) => {
    const show = (over: Record<string, unknown>) => {
      const object = { title: 'One', ...data, ...over } as unknown as CreationNodeData;
      render(<AnatomyFieldEditor data={object} label="List" control={anatomyFieldOf(object, name)!} onChange={vi.fn()} />);
    };
    show({});
    for (const box of screen.getAllByRole('textbox')) expect(box).toBeEnabled();
    cleanup();
    show(taken);
    for (const box of screen.getAllByRole('textbox')) expect(box).toBeDisabled();
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  const edited = (object: Record<string, unknown>, name: string) => {
    const onChange = vi.fn();
    render(anatomyFieldEditor({ id: 'n1', data: { title: 'One', ...object } as unknown as CreationNodeData }, name, 'List', onChange)!);
    return onChange;
  };
  const add = (text: string) => {
    const box = screen.getAllByRole('textbox').at(-1)!;
    fireEvent.change(box, { target: { value: text } });
    fireEvent.keyDown(box, { key: 'Enter' });
  };

  it('regression: the first stage added to a pipeline that names none joins the stages its board draws', () => {
    const onChange = edited({ kind: 'salesPipeline' }, 'stages');
    add('demo');
    expect(onChange).toHaveBeenCalledWith({ stages: [...readPipelineModel({}).stages, 'demo'] });
  });

  it('regression: levels named only by the grid\'s header are the ones edited, and the header is written with them', () => {
    const onChange = edited({ kind: 'rubric', criteria: { columns: ['Fail', 'Pass'], rows: [] } }, 'levels');
    add('Credit');
    const levels = ['Fail', 'Pass', 'Credit'];
    expect(onChange).toHaveBeenCalledWith({ levels, criteria: { columns: levels, rows: [] } });
  });

  it('regression: a prompt that declares no variables is edited from the placeholders its body uses', () => {
    const onChange = edited({ kind: 'prompt', body: 'Hi {{ name }}, about {{order_id}}', variables: [] }, 'variables');
    add('tone');
    expect(onChange).toHaveBeenCalledWith({ variables: ['name', 'order_id', 'tone'] });
  });

  it('regression: an empty list says what the object uses meanwhile, in every language', () => {
    edited({ kind: 'gradebook', assignments: [] }, 'assignments');
    expect(screen.getByText(/emptyAllAssignments$/)).toBeInTheDocument();
    cleanup();
    edited({ kind: 'labelSet', options: [] }, 'options');
    expect(screen.queryByText(/emptyAllAssignments$/)).toBeNull();
    for (const { creationCanvas: { listEditor } } of [en, de, es, fr, zh]) expect(listEditor.emptyAllAssignments).toBeTruthy();
  });

  it('regression: what is half typed for one object is not carried to the next', () => {
    const editor = (id: string) => anatomyFieldEditor({ id, data: { kind: 'salesPipeline', title: id } as unknown as CreationNodeData }, 'stages', 'List', vi.fn())!;
    const { rerender } = render(editor('n1'));
    fireEvent.change(screen.getAllByRole('textbox').at(-1)!, { target: { value: 'de' } });
    rerender(editor('n2'));
    expect(screen.getAllByRole('textbox').at(-1)).toHaveValue('');
  });

  it('a field only the object\'s own editor can change has none here', () => {
    expect(anatomyFieldOf({ kind: 'website', title: 'Shop', pages: [] } as unknown as CreationNodeData, 'pages')).toBeNull();
    expect(anatomyFieldOf(mail(), 'nothingSuch')).toBeNull();
  });
});
