import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { Checkbox } from './Checkbox';
import { QuantityStepper } from './QuantityStepper';
import { SearchField } from './SearchField';
import { Select } from './Select';
import { TextField } from './TextField';

describe('TextField', () => {
  it('should_link_the_label_and_hint_to_the_input', () => {
    render(<TextField label="Email" hint="We send order updates here." />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).toHaveAccessibleDescription('We send order updates here.');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('should_announce_the_error_through_aria_describedby', () => {
    render(<TextField label="Email" hint="Hint." error="Enter an email address" />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Hint. Enter an email address');
  });

  it('should_accept_typing_and_a_custom_id', async () => {
    const onChange = vi.fn();
    render(<TextField id="email" label="Email" onChange={onChange} />);
    const input = screen.getByRole('textbox', { name: 'Email' });
    expect(input).toHaveAttribute('id', 'email');
    await userEvent.type(input, 'a');
    expect(onChange).toHaveBeenCalled();
  });

  it('should_have_no_accessibility_violations_in_any_state', async () => {
    const { container } = render(
      <>
        <TextField label="Name" />
        <TextField label="Email" hint="Hint" error="Enter an email address" />
        <TextField label="Disabled" disabled />
      </>,
    );
    await expectNoA11yViolations(container);
  });
});

describe('SearchField', () => {
  it('should_render_a_search_box_with_a_hidden_label', async () => {
    const { container } = render(<SearchField label="Search products" hideLabel />);
    const input = screen.getByRole('searchbox', { name: 'Search products' });
    expect(input).toHaveAttribute('type', 'search');
    await expectNoA11yViolations(container);
  });

  it('should_show_a_visible_label_by_default_with_its_hint', () => {
    render(<SearchField label="Search" hint="By name" />);
    expect(screen.getByText('Search')).not.toHaveClass('sr-only');
    expect(screen.getByRole('searchbox')).toHaveAccessibleDescription('By name');
  });
});

describe('Select', () => {
  it('should_select_an_option_and_show_errors', async () => {
    const { container } = render(
      <Select label="Status" error="Choose a status" defaultValue="">
        <option value="">Any</option>
        <option value="PENDING">Pending</option>
      </Select>,
    );
    const select = screen.getByRole('combobox', { name: 'Status' });
    await userEvent.selectOptions(select, 'Pending');
    expect(select).toHaveValue('PENDING');
    expect(select).toHaveAccessibleDescription('Choose a status');
    await expectNoA11yViolations(container);
  });
});

describe('Checkbox', () => {
  it('should_toggle_from_its_label', async () => {
    const { container } = render(<Checkbox label="Remember me" hint="On this device only" />);
    const box = screen.getByRole('checkbox', { name: 'Remember me' });
    await userEvent.click(screen.getByText('Remember me'));
    expect(box).toBeChecked();
    expect(box).toHaveAccessibleDescription('On this device only');
    await expectNoA11yViolations(container);
  });

  it('should_not_toggle_when_disabled', async () => {
    render(<Checkbox label="Remember me" disabled />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Remember me' }));
    expect(screen.getByRole('checkbox', { name: 'Remember me' })).not.toBeChecked();
  });
});

function Stepper({ initial = 1, max = 3 }: { initial?: number; max?: number }) {
  const [value, setValue] = useState(initial);
  return <QuantityStepper label="Quantity" value={value} onChange={setValue} min={1} max={max} />;
}

describe('QuantityStepper', () => {
  it('should_step_within_bounds_and_disable_at_the_limits', async () => {
    const { container } = render(<Stepper />);
    const input = screen.getByRole('spinbutton', { name: 'Quantity' });
    const decrease = screen.getByRole('button', { name: 'Decrease quantity' });
    const increase = screen.getByRole('button', { name: 'Increase quantity' });
    expect(decrease).toBeDisabled();
    await userEvent.click(increase);
    await userEvent.click(increase);
    expect(input).toHaveValue(3);
    expect(increase).toBeDisabled();
    await userEvent.click(decrease);
    expect(input).toHaveValue(2);
    await expectNoA11yViolations(container);
  });

  it('should_clamp_typed_values', async () => {
    render(<Stepper max={5} />);
    const input = screen.getByRole('spinbutton', { name: 'Quantity' });
    await userEvent.clear(input);
    expect(input).toHaveValue(1);
    await userEvent.type(input, '9');
    expect(input).toHaveValue(5);
  });

  it('should_disable_everything_when_disabled', () => {
    render(<QuantityStepper label="Quantity" value={2} onChange={vi.fn()} disabled />);
    expect(screen.getByRole('spinbutton', { name: 'Quantity' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Increase quantity' })).toBeDisabled();
  });
});
