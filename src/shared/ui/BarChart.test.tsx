import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { BarChart, type BarChartProps } from './BarChart';

const base: BarChartProps = {
  title: 'Calls per day',
  description: 'Each bar is the number of assistant calls in that group.',
  xLabel: 'Calls',
  yLabel: 'Day',
  data: [
    { label: '28 Nov 2026', value: 5 },
    { label: '29 Nov 2026', value: 0 },
    { label: '30 Nov 2026', value: 12 },
    { label: '1 Dec 2026', value: 3 },
  ],
};

function renderChart(props: Partial<BarChartProps> = {}) {
  return render(<BarChart {...base} {...props} />);
}

const bars = (container: Element) => Array.from(container.querySelectorAll('rect.fill-spruce'));

describe('BarChart', () => {
  it('should_caption_the_figure_with_its_title_and_description', async () => {
    const { container } = renderChart();
    const figure = screen.getByRole('figure', { name: /Calls per day/ });
    const caption = within(figure).getByText('Calls per day');
    expect(caption.closest('figcaption')).not.toBeNull();
    expect(within(figure).getByText(base.description)).toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_write_both_axis_labels_as_text', () => {
    renderChart();
    expect(screen.getByText('Day')).toBeInTheDocument();
    expect(screen.getByText('Calls')).toBeInTheDocument();
  });

  it('should_size_each_bar_as_a_share_of_the_largest_value', () => {
    const { container } = renderChart();
    expect(bars(container).map((bar) => bar.getAttribute('width'))).toEqual([
      '41.67%',
      '100%',
      '25%',
    ]);
  });

  it('should_draw_no_bar_for_zero_and_still_write_0', () => {
    const { container } = renderChart({ data: [{ label: 'Only', value: 0 }] });
    expect(bars(container)).toHaveLength(0);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('should_write_each_label_and_formatted_value', () => {
    renderChart({ valueFormat: (value) => `${String(value)} calls` });
    for (const { label, value } of base.data) {
      expect(screen.getByText(label)).toBeInTheDocument();
      expect(screen.getByText(`${String(value)} calls`)).toBeInTheDocument();
    }
  });

  it('should_fill_with_token_classes_and_never_an_inline_style', () => {
    const { container } = renderChart();
    expect(container.querySelectorAll('rect.fill-line')).toHaveLength(base.data.length);
    expect(container.querySelector('[style]')).toBeNull();
  });

  it('should_hide_the_graphic_and_point_to_the_table_when_one_exists', async () => {
    const { container } = render(
      <>
        <BarChart {...base} dataTableId="usage-table" />
        <table id="usage-table">
          <caption>Usage by day</caption>
          <tbody>
            <tr>
              <td>5</td>
            </tr>
          </tbody>
        </table>
      </>,
    );
    const figure = screen.getByRole('figure');
    expect(figure).toHaveAttribute('aria-details', 'usage-table');
    expect(container.querySelector('[data-chart]')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await expectNoA11yViolations(container);
  });

  it('should_describe_every_value_in_a_text_alternative_without_a_table', async () => {
    const { container } = renderChart();
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Calls per day: 28 Nov 2026, 5; 29 Nov 2026, 0; 30 Nov 2026, 12; 1 Dec 2026, 3',
    );
    await expectNoA11yViolations(container);
  });

  it('should_render_only_the_caption_without_data', () => {
    const { container } = renderChart({ data: [] });
    expect(screen.getByText('Calls per day')).toBeInTheDocument();
    expect(container.querySelectorAll('rect')).toHaveLength(0);
  });
});
