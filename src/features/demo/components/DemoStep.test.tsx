import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { renderWithRouter } from '@/shared/test/render';
import type { DemoStepCopy } from '../copy';
import { DemoStep } from './DemoStep';

const STEP: DemoStepCopy = {
  order: 6,
  title: 'Ask the assistant a question',
  instruction: 'Fake instruction.',
  lookFor: 'Fake thing to notice.',
  link: { to: '/assistant', label: 'the assistant' },
  prompts: ['First fake prompt', 'Second fake prompt'],
};

function renderStep(step: DemoStepCopy = STEP) {
  return renderWithRouter(
    <ol>
      <DemoStep step={step} />
    </ol>,
  );
}

describe('DemoStep', () => {
  it('should_render_the_numbered_heading_instruction_note_and_link', async () => {
    const { container } = renderStep();
    const item = screen.getByRole('listitem');
    expect(
      within(item).getByRole('heading', { level: 2, name: '6. Ask the assistant a question' }),
    ).toBeInTheDocument();
    expect(within(item).getByText('Fake instruction.')).toBeInTheDocument();
    expect(within(item).getByText('What to look for: Fake thing to notice.')).toBeInTheDocument();
    expect(within(item).getByRole('link', { name: 'Open the assistant' })).toHaveAttribute(
      'href',
      '/assistant',
    );
    await expectNoA11yViolations(container);
  });

  it('should_tie_each_copy_button_to_its_own_prompt', () => {
    renderStep();
    const buttons = screen.getAllByRole('button', { name: 'Copy prompt' });
    expect(buttons).toHaveLength(2);
    const described = buttons.map((button) => {
      const id = button.getAttribute('aria-describedby') ?? '';
      return document.getElementById(id)?.textContent;
    });
    expect(described).toEqual(['First fake prompt', 'Second fake prompt']);
    for (const prompt of ['First fake prompt', 'Second fake prompt']) {
      expect(screen.getByText(prompt).tagName).toBe('Q');
    }
  });

  it('should_render_no_copy_button_without_prompts', () => {
    renderStep({ ...STEP, prompts: undefined });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
