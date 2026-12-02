import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EXPLANATION_LABEL } from '@/shared/lib/orders';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { AssistantExplanation } from '@/shared/ui/AssistantExplanation';
import { OrderOutcome } from './OrderOutcome';

describe('OrderOutcome', () => {
  it('should_show_the_explanation_with_its_label', async () => {
    const { container } = render(
      <OrderOutcome
        outcome={{ kind: 'explained', text: 'Fake explanation.', label: EXPLANATION_LABEL }}
      />,
    );
    expect(screen.getByText('Written by the assistant from the order events')).toBeInTheDocument();
    expect(screen.getByText('Fake explanation.')).toBeInTheDocument();
    expect(screen.getByText('This order was cancelled')).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_markup_as_literal_text', () => {
    const { container } = render(
      <OrderOutcome
        outcome={{ kind: 'explained', text: '<b>card</b> declined', label: EXPLANATION_LABEL }}
      />,
    );
    expect(screen.getByText('<b>card</b> declined')).toBeInTheDocument();
    expect(container.querySelector('b')).toBeNull();
  });

  it('should_show_the_cancellation_reason_for_a_cancelled_order', async () => {
    const { container } = render(
      <OrderOutcome outcome={{ kind: 'reason', text: 'payment failed: card declined' }} />,
    );
    expect(screen.getByText('This order was cancelled')).toBeInTheDocument();
    expect(screen.getByText('payment failed: card declined')).toBeInTheDocument();
    expect(screen.queryByText(EXPLANATION_LABEL)).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_only_the_plain_message_without_reason_or_explanation', async () => {
    const { container } = render(<OrderOutcome outcome={{ kind: 'plain' }} />);
    expect(container).toHaveTextContent(/^This order was cancelled$/);
    await expectNoA11yViolations(container);
  });

  it('should_never_render_advisory_fields', () => {
    const outcome = {
      kind: 'explained',
      text: 'Fake explanation.',
      label: EXPLANATION_LABEL,
      suggestedAction: 'Fake suggested action',
      confidence: 0.9,
    } as const;
    const { container } = render(<OrderOutcome outcome={outcome} />);
    expect(container).not.toHaveTextContent('Fake suggested action');
    expect(container).not.toHaveTextContent('0.9');
  });

  it('should_wrap_long_text_within_65_characters_per_line', () => {
    render(<OrderOutcome outcome={{ kind: 'reason', text: 'x'.repeat(500) }} />);
    expect(screen.getByText('x'.repeat(500))).toHaveClass('break-words', 'max-w-prose');
  });

  it('should_render_the_explanation_exactly_like_the_shared_assistant_block', () => {
    const text = 'Fake <b>explanation</b>.\nSecond line.';
    const outcome = render(
      <OrderOutcome outcome={{ kind: 'explained', text, label: EXPLANATION_LABEL }} />,
    );
    const shared = render(<AssistantExplanation text={text} />);
    const blockOf = (container: HTMLElement) =>
      Array.from(container.querySelectorAll('p')).find(
        (node) => node.textContent === EXPLANATION_LABEL,
      )?.parentElement;
    const fromOrder = blockOf(outcome.container);
    const alone = blockOf(shared.container);
    expect(fromOrder).toBeDefined();
    expect(fromOrder?.outerHTML).toBe(alone?.outerHTML);
    expect(fromOrder?.querySelector('b')).toBeNull();
  });
});
