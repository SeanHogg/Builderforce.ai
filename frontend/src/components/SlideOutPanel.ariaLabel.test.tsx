import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SlideOutPanel } from './SlideOutPanel';

describe('the name of a slide-out dialog', () => {
  it('regression: a title that is not a plain string still gives the dialog its own name', async () => {
    render(<SlideOutPanel open onClose={() => {}} title={<em>Money</em>} ariaLabel="Finance">body</SlideOutPanel>);
    expect(await screen.findByRole('dialog', { name: 'Finance' })).toHaveTextContent('Money');
  });

  it('is the title when no other name is given', async () => {
    render(<SlideOutPanel open onClose={() => {}} title="Edit">body</SlideOutPanel>);
    expect(await screen.findByRole('dialog', { name: 'Edit' })).toBeInTheDocument();
  });
});
