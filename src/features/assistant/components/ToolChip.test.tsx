import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import type { ToolLabel } from '../lib/tools';
import { ToolChip } from './ToolChip';

const CASES: readonly [ToolLabel, string][] = [
  ['orders', 'Looked up your orders'],
  ['products', 'Checked product stock'],
  ['notifications', 'Read your notifications'],
  ['cancellation', 'Prepared a cancellation for your approval'],
  ['other', 'Looked something up'],
];

describe('ToolChip', () => {
  it.each(CASES)('should_show_plain_words_for_%s', async (label, words) => {
    const { container } = render(
      <ul aria-label="What the assistant did">
        <ToolChip label={label} />
      </ul>,
    );
    const chip = screen.getByRole('listitem');
    expect(chip).toHaveTextContent(words);
    expect(chip).not.toHaveTextContent(/_/);
    expect(chip.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(chip.querySelector('button, a')).toBeNull();
    await expectNoA11yViolations(container);
  });
});
