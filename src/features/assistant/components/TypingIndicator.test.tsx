import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { TypingIndicator } from './TypingIndicator';

describe('TypingIndicator', () => {
  it('should_always_show_the_words_and_hide_the_animated_dots', async () => {
    const { container } = render(<TypingIndicator />);
    expect(screen.getByText('Assistant is writing…')).toBeInTheDocument();
    const dots = container.querySelector('[aria-hidden="true"]');
    expect(dots).not.toBeNull();
    for (const dot of dots?.children ?? []) {
      expect(dot.className).toMatch(/motion-safe:animate-pulse/);
      expect(dot.className).not.toMatch(/(^| )animate-/);
    }
    await expectNoA11yViolations(container);
  });
});
