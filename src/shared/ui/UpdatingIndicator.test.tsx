import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { UpdatingIndicator } from './UpdatingIndicator';

describe('UpdatingIndicator', () => {
  it('should_show_the_word_updating_with_a_decorative_dot', async () => {
    const { container } = render(<UpdatingIndicator />);
    expect(screen.getByText('Updating')).toBeVisible();
    const dot = container.querySelector('[aria-hidden="true"]');
    expect(dot).not.toBeNull();
    expect(dot).not.toHaveTextContent(/./);
    await expectNoA11yViolations(container);
  });

  it('should_not_be_a_live_region', () => {
    const { container } = render(<UpdatingIndicator />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(container.querySelector('[aria-live]')).toBeNull();
  });

  it('should_pulse_only_when_motion_is_allowed', () => {
    const { container } = render(<UpdatingIndicator />);
    expect(container.querySelector('.motion-safe\\:animate-ping')).not.toBeNull();
    expect(container.querySelector('.animate-ping')).toBeNull();
  });
});
