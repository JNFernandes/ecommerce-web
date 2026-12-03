import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { NotificationKind } from '@/shared/lib/notifications';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { NotificationTypeLabel } from './NotificationTypeLabel';

const KINDS: readonly [NotificationKind, string][] = [
  ['received', 'Order received'],
  ['confirmed', 'Order confirmed'],
  ['cancelled', 'Order cancelled'],
  ['refunded', 'Payment refunded'],
  ['explanation', 'Cancellation explained'],
  ['unknown', 'Update'],
];

describe('NotificationTypeLabel', () => {
  it.each(KINDS)('should_show_the_icon_and_word_of_%s', async (kind, word) => {
    const { container } = render(<NotificationTypeLabel kind={kind} />);
    expect(screen.getByText(word)).toBeInTheDocument();
    const icon = container.querySelector('svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    await expectNoA11yViolations(container);
  });

  it('should_give_every_kind_a_different_icon', () => {
    const shapes = KINDS.map(([kind]) => {
      const { container, unmount } = render(<NotificationTypeLabel kind={kind} />);
      const shape = container.querySelector('svg')?.innerHTML ?? '';
      unmount();
      return shape;
    });
    expect(new Set(shapes).size).toBe(KINDS.length);
  });

  it('should_keep_the_word_as_text_for_a_greyscale_reading', () => {
    const { container } = render(<NotificationTypeLabel kind="cancelled" />);
    expect(container).toHaveTextContent('Order cancelled');
  });
});
