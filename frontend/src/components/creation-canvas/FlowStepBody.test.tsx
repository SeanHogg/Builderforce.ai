import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CreationNode } from './CreationNode';
import { FlowStepBody, FlowStepOutletRail } from './FlowStepBody';
import type { CreationNodeData } from './types';

const node = (data: Partial<CreationNodeData>): CreationNodeData =>
  ({ kind: 'flowStep', title: 'Research', stepKind: 'agent', ...data } as CreationNodeData);

describe('FlowStepBody live run status', () => {
  it('paints a running graph node as live status on the canvas step', () => {
    render(<FlowStepBody data={node({ workflowRunStatus: 'running' })} />);
    const row = screen.getByTestId('flow-step-run-status');
    expect(row).toHaveAttribute('data-status', 'running');
  });

  it('paints completed and failed the same way', () => {
    const { rerender } = render(<FlowStepBody data={node({ workflowRunStatus: 'completed' })} />);
    expect(screen.getByTestId('flow-step-run-status')).toHaveAttribute('data-status', 'completed');
    rerender(<FlowStepBody data={node({ workflowRunStatus: 'failed' })} />);
    expect(screen.getByTestId('flow-step-run-status')).toHaveAttribute('data-status', 'failed');
  });

  it('hides the live-status row when the step has never run', () => {
    render(<FlowStepBody data={node({})} />);
    expect(screen.queryByTestId('flow-step-run-status')).not.toBeInTheDocument();
  });
});

describe('the canvas a step nests', () => {
  it.each([
    [{ canvasSessionId: 's2', canvasTitle: 'Untitled session' }, 'creationCanvas.untitledSession'],
    [{ canvasSessionId: 's1', canvasTitle: 'Budget' }, 'Budget'],
    [{ canvasSessionId: 's0' }, 's0'],
  ])('regression: %j is named on the card as the lists of sessions name it', (stepConfig, name) => {
    render(<FlowStepBody data={node({ stepKind: 'subflow', stepConfig })} />);
    expect(screen.getByText(name)).toBeInTheDocument();
  });
});

describe('the outlets of a step that decides', () => {
  const outletNames = () => [...screen.getByTestId('flow-step-outlets').querySelectorAll('b')].map((name) => name.textContent);

  it('regression: a card names every outlet once, as a card and as a mark', () => {
    const decides = node({ stepKind: 'switch', stepConfig: { cases: [{ match: 'paid', name: 'Paid' }], fallback: 'Refused' } });
    const { rerender } = render(<CreationNode id="step" data={decides} />);
    expect(outletNames()).toEqual(['Paid', 'Refused']);
    rerender(<CreationNode id="step" data={{ ...decides, density: 'minimized' }} />);
    expect(outletNames()).toEqual(['Paid', 'Refused']);
  });

  it('names none on a step with one way on, or on any other object', () => {
    const { container, rerender } = render(<FlowStepOutletRail data={node({})} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<FlowStepOutletRail data={node({ kind: 'note', stepKind: 'switch' })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
