import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EXPLANATION_LABEL } from '@/shared/lib/orders';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { AssistantExplanation } from './AssistantExplanation';

const LONG = `${'A very long fake explanation. '.repeat(17)}End.`.slice(0, 500);

describe('AssistantExplanation', () => {
  it('should_show_the_label_and_the_text', async () => {
    const { container } = render(<AssistantExplanation text="Fake explanation." />);
    expect(EXPLANATION_LABEL).toBe('Written by the assistant from the order events');
    const label = screen.getByText(EXPLANATION_LABEL);
    expect(label.tagName).toBe('P');
    expect(screen.getByText('Fake explanation.')).toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_show_markup_as_literal_text', () => {
    const { container } = render(
      <AssistantExplanation text="<b>card</b> declined <script>x</script>" />,
    );
    expect(screen.getByText('<b>card</b> declined <script>x</script>')).toBeInTheDocument();
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });

  it('should_keep_line_breaks_and_wrap_long_text', () => {
    render(<AssistantExplanation text={`First line.\nSecond line. ${LONG}`} />);
    const text = screen.getByText(/First line\./);
    expect(text.textContent).toContain('First line.\nSecond line.');
    expect(text).toHaveClass('whitespace-pre-line', 'break-words', 'max-w-prose');
  });

  it.each([2, 3] as const)('should_render_the_label_as_a_level_%i_heading', (level) => {
    render(<AssistantExplanation text="Fake explanation." headingLevel={level} />);
    expect(screen.getByRole('heading', { level, name: EXPLANATION_LABEL })).toBeInTheDocument();
  });

  it('should_render_its_children_inside_the_block', async () => {
    const { container } = render(
      <AssistantExplanation text="Fake explanation.">
        <a href="/orders/x">View order</a>
      </AssistantExplanation>,
    );
    const block = screen.getByText(EXPLANATION_LABEL).parentElement;
    expect(block).toContainElement(screen.getByRole('link', { name: 'View order' }));
    await expectNoA11yViolations(container);
  });
});
