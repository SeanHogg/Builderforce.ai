import '@/lib/specObjectSets';
import '@/lib/canvasKindSettings.outreach';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CreationNodeData } from '../types';
import { AnatomyFieldEditor, anatomyFieldOf } from './AnatomyFieldEditor';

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

  it('a field only the object\'s own editor can change has none here', () => {
    expect(anatomyFieldOf({ kind: 'website', title: 'Shop', pages: [] } as unknown as CreationNodeData, 'pages')).toBeNull();
    expect(anatomyFieldOf(mail(), 'nothingSuch')).toBeNull();
  });
});
