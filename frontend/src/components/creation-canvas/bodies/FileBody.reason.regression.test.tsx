import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { CreationNodeData } from '../types';
import { FileBody } from './FileBody';

const show = (data: object) => render(<FileBody id="card" data={{ kind: 'file', title: 'tower.glb', fileName: 'tower.glb', ...data } as CreationNodeData} />);

it('regression: a file that could not become more than a file says why on its card', () => {
  show({ summary: 'This file is 60 MB.' });
  expect(screen.getByText('This file is 60 MB.')).toBeTruthy();
});

it('says that it has no preview when there is no reason to give', () => {
  show({});
  expect(screen.getByText('creationCanvas.node.filePreviewUnavailable')).toBeTruthy();
});
