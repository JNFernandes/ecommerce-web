import type { CancellationOutcome } from '@/shared/lib/orders';

export interface OrderOutcomeProps {
  readonly outcome: CancellationOutcome;
}

const textClasses = 'max-w-prose text-base break-words whitespace-pre-line text-ink';

/**
 * Why a cancelled order was cancelled (contracts/ui.md "Outcome"): the assistant's explanation
 * under its label, else the cancellation reason, else a plain message. Every text is a React text
 * node (never markup), wraps at 65 characters per line and only what the platform sent is shown.
 */
export function OrderOutcome({ outcome }: OrderOutcomeProps) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-panel border border-line bg-paper p-6">
      <p className="text-base font-semibold text-ink">This order was cancelled</p>
      {outcome.kind === 'explained' ? (
        <div className="flex flex-col gap-2 rounded-panel bg-spruce-tint p-4">
          <p className="text-sm font-semibold text-ink">{outcome.label}</p>
          <p className={textClasses}>{outcome.text}</p>
        </div>
      ) : null}
      {outcome.kind === 'reason' ? <p className={textClasses}>{outcome.text}</p> : null}
    </div>
  );
}
