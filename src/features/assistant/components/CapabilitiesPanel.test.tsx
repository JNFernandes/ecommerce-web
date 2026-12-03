import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { CapabilitiesPanel } from './CapabilitiesPanel';

describe('CapabilitiesPanel', () => {
  it('should_list_what_the_assistant_can_do_in_a_labelled_aside', async () => {
    const { container } = render(<CapabilitiesPanel />);
    const aside = screen.getByRole('complementary', { name: 'What it can do' });
    expect(within(aside).getByRole('heading', { level: 2, name: 'What it can do' })).toBeVisible();
    expect(
      within(aside)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Read your orders',
      'Check products and stock',
      'Explain your notifications',
      'Cancel a pending order, only after you approve',
    ]);
    await expectNoA11yViolations(container);
  });
});
