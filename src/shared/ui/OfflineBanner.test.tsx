import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { OfflineBanner } from './OfflineBanner';

const MESSAGE = 'You are offline. Changes will not be sent.';

describe('OfflineBanner', () => {
  it('should_show_the_warning_icon_and_words_while_offline', async () => {
    const { container } = render(<OfflineBanner offline />);
    const region = screen.getByRole('status');
    expect(region).toHaveTextContent(MESSAGE);
    expect(region.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_keep_an_empty_region_while_online', async () => {
    const { container } = render(<OfflineBanner offline={false} />);
    const region = screen.getByRole('status');
    expect(region).toBeEmptyDOMElement();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_announce_the_change_in_the_same_region', () => {
    const { rerender } = render(<OfflineBanner offline={false} />);
    const region = screen.getByRole('status');
    rerender(<OfflineBanner offline />);
    expect(screen.getByRole('status')).toBe(region);
    expect(region).toHaveTextContent(MESSAGE);
  });
});
