import { useId } from 'react';
import { cn } from '@/shared/lib/cn';

export interface BarChartDatum {
  readonly label: string;
  readonly value: number;
}

export interface BarChartProps {
  readonly title: string;
  /** What a bar means; when a table holds the same numbers, say so here. */
  readonly description: string;
  /** What the bar length measures, e.g. "Calls". */
  readonly xLabel: string;
  /** What each bar is, e.g. "Day". */
  readonly yLabel: string;
  readonly data: readonly BarChartDatum[];
  readonly valueFormat?: (value: number) => string;
  /**
   * The id of a table with the same numbers. When set, the graphic is hidden from assistive
   * technology and the figure points to the table (`aria-details`); otherwise the graphic is an
   * image whose name lists every label and value.
   */
  readonly dataTableId?: string;
  readonly className?: string;
}

const COUNT_FORMAT = new Intl.NumberFormat('en-US');
const defaultFormat = (value: number) => COUNT_FORMAT.format(value);

/** `value` as a share of `max`, written for an SVG `width` attribute ("41.67%"). */
function widthOf(value: number, max: number): string {
  return `${String(Number(((value / max) * 100).toFixed(2)))}%`;
}

/**
 * A horizontal bar chart without a library (specs/007-admin-area research R12): a `<figure>` whose
 * caption holds the title and description, both axis labels as text, and one row per datum with
 * its label, a bar and its formatted value. Bars are SVG `<rect>`s whose `width` attribute is a
 * share of the largest value (never an inline style), filled with token classes; a zero draws no
 * bar but still writes "0", so meaning never rests on colour or length alone. Labels sit above
 * their bars below `sm`. No animation.
 */
export function BarChart({
  title,
  description,
  xLabel,
  yLabel,
  data,
  valueFormat = defaultFormat,
  dataTableId,
  className,
}: BarChartProps) {
  const max = Math.max(0, ...data.map((datum) => datum.value));
  const alternative = `${title}: ${data
    .map((datum) => `${datum.label}, ${valueFormat(datum.value)}`)
    .join('; ')}`;
  const hidden = dataTableId !== undefined;
  const titleId = useId();

  return (
    <figure
      aria-labelledby={titleId}
      aria-details={dataTableId}
      className={cn(
        'flex min-w-0 flex-col gap-4 rounded-panel border border-line bg-paper p-4',
        className,
      )}
    >
      <figcaption className="flex flex-col gap-1">
        <span id={titleId} className="font-semibold text-ink">
          {title}
        </span>
        <span className="max-w-prose text-sm text-ink-soft">{description}</span>
      </figcaption>
      {data.length > 0 ? (
        <div
          data-chart=""
          role={hidden ? undefined : 'img'}
          aria-label={hidden ? undefined : alternative}
          aria-hidden={hidden ? true : undefined}
          className="flex flex-col gap-3"
        >
          <div className="flex justify-between gap-3 text-sm font-semibold text-ink-soft">
            <span>{yLabel}</span>
            <span>{xLabel}</span>
          </div>
          {data.map((datum, index) => (
            <div
              key={`${datum.label}-${String(index)}`}
              className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3"
            >
              <span className="text-sm break-words text-ink sm:w-40 sm:shrink-0">
                {datum.label}
              </span>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <svg className="h-4 min-w-0 flex-1" focusable="false" aria-hidden="true">
                  <rect width="100%" height="100%" rx="2" className="fill-line" />
                  {datum.value > 0 && max > 0 ? (
                    <rect
                      width={widthOf(datum.value, max)}
                      height="100%"
                      rx="2"
                      className="fill-spruce"
                    />
                  ) : null}
                </svg>
                <span className="w-16 shrink-0 text-right text-sm text-ink tabular-nums">
                  {valueFormat(datum.value)}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </figure>
  );
}
