import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { QuantityStepper } from './QuantityStepper';

function Controlled({ initial = 2, max = 5 }: { initial?: number; max?: number }) {
  const [value, setValue] = useState(initial);
  return (
    <QuantityStepper
      label="Quantity of Wireless Mouse"
      value={value}
      onChange={setValue}
      max={max}
    />
  );
}

describe('QuantityStepper', () => {
  it('should_label_the_input_and_both_buttons', async () => {
    const { container } = render(<Controlled />);
    expect(screen.getByRole('spinbutton', { name: 'Quantity of Wireless Mouse' })).toHaveValue(2);
    expect(
      screen.getByRole('button', { name: 'Decrease quantity of wireless mouse' }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: 'Increase quantity of wireless mouse' }),
    ).toBeEnabled();
    await expectNoA11yViolations(container);
  });

  it('should_step_the_value_with_the_buttons', async () => {
    render(<Controlled />);
    await userEvent.click(screen.getByRole('button', { name: /increase/i }));
    expect(screen.getByRole('spinbutton')).toHaveValue(3);
    await userEvent.click(screen.getByRole('button', { name: /decrease/i }));
    await userEvent.click(screen.getByRole('button', { name: /decrease/i }));
    expect(screen.getByRole('spinbutton')).toHaveValue(1);
    expect(screen.getByRole('button', { name: /decrease/i })).toBeDisabled();
  });

  it('should_disable_increase_at_the_maximum', () => {
    render(<Controlled initial={5} max={5} />);
    expect(screen.getByRole('button', { name: /increase/i })).toBeDisabled();
  });

  it.each<[string, number]>([
    ['9', 5],
    ['3', 3],
    ['0', 1],
    ['-4', 1],
    ['2.6', 3],
    ['', 1],
  ])('should_clamp_a_typed_%j_to_%s', (typed, expected) => {
    const onChange = vi.fn();
    render(<QuantityStepper label="Quantity" value={2} onChange={onChange} max={5} />);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: typed } });
    expect(onChange).toHaveBeenLastCalledWith(expected);
  });

  it('should_clamp_text_to_the_minimum', () => {
    const onChange = vi.fn();
    render(<QuantityStepper label="Quantity" value={2} onChange={onChange} max={5} />);
    const input = screen.getByRole<HTMLInputElement>('spinbutton');
    // A number input reports non-numeric text as NaN.
    Object.defineProperty(input, 'valueAsNumber', { configurable: true, value: Number.NaN });
    fireEvent.change(input, { target: { value: '7' } });
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  it('should_link_the_input_to_its_description', async () => {
    const { container } = render(
      <>
        <span id="stock-hint">Only 3 left</span>
        <QuantityStepper
          label="Quantity of Webcam"
          value={1}
          onChange={vi.fn()}
          max={3}
          describedBy="stock-hint"
        />
      </>,
    );
    const input = screen.getByRole('spinbutton', { name: 'Quantity of Webcam' });
    expect(input).toHaveAttribute('aria-describedby', 'stock-hint');
    expect(input).toHaveAccessibleDescription('Only 3 left');
    await expectNoA11yViolations(container);
  });

  it('should_have_no_description_by_default', () => {
    render(<QuantityStepper label="Quantity" value={1} onChange={vi.fn()} />);
    expect(screen.getByRole('spinbutton')).not.toHaveAttribute('aria-describedby');
  });
});
