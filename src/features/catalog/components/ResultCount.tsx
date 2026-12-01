import type { Ref } from 'react';

export interface ResultCountProps {
  readonly count: number;
  /** Focus target after a page change (`tabIndex={-1}`). */
  readonly ref?: Ref<HTMLParagraphElement>;
}

/** "{n} products": the visible count line, announced politely when it changes. */
export function ResultCount({ count, ref }: ResultCountProps) {
  return (
    <p ref={ref} role="status" tabIndex={-1} className="text-sm text-ink-soft">
      {count === 1 ? '1 product' : `${String(count)} products`}
    </p>
  );
}
