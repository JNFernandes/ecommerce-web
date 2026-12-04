import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { UsageRangeForm } from './UsageRangeForm';

const APPLIED = { from: '2026-11-28', to: '2026-12-04' };
const HINT = 'Dates are in UTC, both included, up to 90 days.';

function renderForm(props: { refused?: boolean } = {}) {
  const onApply = vi.fn();
  const view = render(<UsageRangeForm applied={APPLIED} onApply={onApply} {...props} />);
  return { ...view, onApply, user: userEvent.setup() };
}

const start = () => screen.getByLabelText('Start date');
const end = () => screen.getByLabelText('End date');

async function enter(
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
  value: string,
): Promise<void> {
  await user.clear(field);
  if (value !== '') await user.type(field, value);
}

describe('UsageRangeForm', () => {
  it('should_show_a_labelled_form_seeded_from_the_applied_range', async () => {
    const { container } = renderForm();
    expect(screen.getByRole('form', { name: 'Date range' })).toBeInTheDocument();
    expect(start()).toHaveValue('2026-11-28');
    expect(end()).toHaveValue('2026-12-04');
    expect(start()).toHaveAttribute('type', 'date');
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(start()).toHaveAccessibleDescription(HINT);
    expect(screen.getByRole('button', { name: 'Apply' })).toHaveAttribute('type', 'submit');
    await expectNoA11yViolations(container);
  });

  it('should_apply_a_valid_range', async () => {
    const { user, onApply } = renderForm();
    await enter(user, start(), '2026-11-01');
    await enter(user, end(), '2026-11-30');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledExactlyOnceWith({ from: '2026-11-01', to: '2026-11-30' });
    expect(start()).not.toHaveAttribute('aria-invalid');
  });

  it('should_refuse_a_range_longer_than_90_days_without_applying_it', async () => {
    const { user, onApply, container } = renderForm();
    await enter(user, start(), '2026-08-06');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByText('Choose a range of 90 days or less.')).toBeInTheDocument();
    expect(start()).toHaveAttribute('aria-invalid', 'true');
    expect(end()).toHaveAttribute('aria-invalid', 'true');
    expect(start()).toHaveAccessibleDescription(`${HINT} Choose a range of 90 days or less.`);
    expect(start()).toHaveFocus();
    await expectNoA11yViolations(container);
  });

  it('should_refuse_a_reversed_range_and_focus_the_start_date', async () => {
    const { user, onApply } = renderForm();
    await enter(user, start(), '2026-12-05');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(
      screen.getByText('The start date must be on or before the end date.'),
    ).toBeInTheDocument();
    expect(start()).toHaveFocus();
  });

  it('should_ask_for_a_real_date_and_focus_the_field_that_is_not_one', async () => {
    const { user, onApply } = renderForm();
    await enter(user, end(), '');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByText('Enter a date as year, month and day.')).toBeInTheDocument();
    expect(end()).toHaveFocus();
    expect(end()).toHaveAttribute('aria-invalid', 'true');
    expect(start()).not.toHaveAttribute('aria-invalid');
  });

  it('should_announce_the_message_in_a_polite_region', async () => {
    const { user } = renderForm();
    await enter(user, start(), '2026-12-05');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    const message = screen.getByText('The start date must be on or before the end date.');
    expect(message.closest('[aria-live="polite"]')).not.toBeNull();
  });

  it('should_clear_the_message_once_a_valid_range_is_applied', async () => {
    const { user, onApply } = renderForm();
    await enter(user, start(), '2026-12-05');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await enter(user, start(), '2026-12-01');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onApply).toHaveBeenCalledOnce();
    expect(
      screen.queryByText('The start date must be on or before the end date.'),
    ).not.toBeInTheDocument();
  });

  it('should_show_a_plain_message_when_the_service_refused_the_range', async () => {
    const { container } = renderForm({ refused: true });
    const message = "This date range can't be shown. Choose a range of 90 days or less.";
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(start()).toHaveAccessibleDescription(`${HINT} ${message}`);
    expect(container.textContent).not.toMatch(/422/);
    await expectNoA11yViolations(container);
  });

  it('should_re_seed_the_dates_when_the_applied_range_changes', () => {
    const onApply = vi.fn();
    const { rerender } = render(<UsageRangeForm applied={APPLIED} onApply={onApply} />);
    rerender(
      <UsageRangeForm applied={{ from: '2026-10-01', to: '2026-10-31' }} onApply={onApply} />,
    );
    expect(start()).toHaveValue('2026-10-01');
    expect(end()).toHaveValue('2026-10-31');
  });

  it('should_stack_the_dates_on_small_screens', () => {
    renderForm();
    const row = start().closest('form')?.firstElementChild;
    expect(row).toHaveClass('flex-col', 'sm:flex-row');
  });
});
