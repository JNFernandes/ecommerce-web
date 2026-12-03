import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { UserMessage } from './UserMessage';

function renderMessage(text: string) {
  return render(
    <ol>
      <UserMessage text={text} />
    </ol>,
  );
}

describe('UserMessage', () => {
  it('should_show_the_text_in_a_right_aligned_ink_bubble_with_a_hidden_prefix', async () => {
    const { container } = renderMessage('What is the status of my last order?');
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('You said: What is the status of my last order?');
    expect(item).toHaveClass('justify-end');
    const bubble = item.querySelector('p');
    expect(bubble).toHaveClass('bg-ink', 'text-paper', 'rounded-panel', 'whitespace-pre-wrap');
    expect(screen.getByText('You said:')).toHaveClass('sr-only');
    await expectNoA11yViolations(container);
  });

  it('should_show_markup_as_literal_text', () => {
    const { container } = renderMessage('<b>bold</b> **not bold**');
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('strong')).toBeNull();
    expect(screen.getByRole('listitem')).toHaveTextContent('<b>bold</b> **not bold**');
  });
});
