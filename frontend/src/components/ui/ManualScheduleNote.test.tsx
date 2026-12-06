import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ManualScheduleNote } from './ManualScheduleNote';

describe('ManualScheduleNote', () => {
  it('renders the one shared manual-processing copy', () => {
    render(<ManualScheduleNote />);
    expect(screen.getByTestId('manual-schedule-note').textContent).toBe('common.schedule.manualProcessing');
  });

  it('accepts a host class instead of its own styling', () => {
    render(<ManualScheduleNote className="host" />);
    expect(screen.getByTestId('manual-schedule-note')).toHaveClass('host');
  });
});
