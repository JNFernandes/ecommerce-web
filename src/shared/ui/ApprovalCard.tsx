import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { cn } from '@/shared/lib/cn';
import { formatCountdown, formatTime } from '@/shared/lib/time';
import { useNow } from '@/shared/lib/useNow';
import { Button } from './Button';
import { AlertIcon, CheckIcon, ClockIcon, InfoIcon } from './icons';

export interface ApprovalSummaryItem {
  readonly label: string;
  readonly value: ReactNode;
}

/** Where a card is: only `waiting` accepts a decision (specs/006-assistant-approval R8). */
export type ApprovalPhase = 'waiting' | 'sending' | 'checking' | 'failed' | 'closed';

/**
 * How a closed card ended. `neutral` covers declined and expired, `warning` an uncertain result:
 * no outcome is ever shown as an error.
 */
export interface ApprovalOutcome {
  readonly tone: 'done' | 'neutral' | 'warning';
  readonly text: string;
}

/** A decision that could not be sent, shown in `failed` with a way to retry. */
export interface ApprovalError {
  readonly text: string;
  readonly reference?: string | undefined;
  readonly retryLabel?: string | undefined;
  readonly onRetry?: (() => void) | undefined;
}

/** The outcome of a card closed by its expiry, built in. */
const APPROVAL_EXPIRED_OUTCOME: ApprovalOutcome = {
  tone: 'neutral',
  text: 'Not approved. Nothing was changed.',
};

export interface ApprovalCardProps {
  /** Names the action, e.g. "Cancel order". */
  readonly title: string;
  /** The exact details from the `approval.required` event. */
  readonly summary: readonly ApprovalSummaryItem[];
  /** Extra words under the title, e.g. for an action the page cannot describe. */
  readonly description?: ReactNode;
  /** ISO 8601 expiry from the event; unparsable means already expired. */
  readonly expiresAt: string;
  /** The destructive action, e.g. "Approve cancellation". */
  readonly approveLabel: string;
  /** The neutral choice, e.g. "Keep the order". */
  readonly declineLabel: string;
  /** Omit to show only the decline button (an action the page cannot describe). */
  readonly onApprove?: (() => void) | undefined;
  readonly onDecline: () => void;
  /** Called once when the countdown reaches zero while the card is waiting. */
  readonly onExpire: () => void;
  readonly phase: ApprovalPhase;
  /** Shown in `closed`; the built-in expired outcome when none is given. */
  readonly outcome?: ApprovalOutcome | null | undefined;
  /** Shown in `failed`. */
  readonly error?: ApprovalError | null | undefined;
  /** Receives the outcome line, focusable with `tabIndex={-1}` (FR-022). */
  readonly outcomeRef?: Ref<HTMLParagraphElement> | undefined;
  /** Clock source for tests; defaults to `useNow(1000)`. */
  readonly now?: number | undefined;
  readonly className?: string;
}

const OUTCOME_STYLE = {
  done: { classes: 'bg-spruce-tint text-spruce', icon: <CheckIcon className="size-4 shrink-0" /> },
  neutral: { classes: 'bg-bone text-ink', icon: <InfoIcon className="size-4 shrink-0" /> },
  warning: {
    classes: 'bg-amber-tint text-amber-text',
    icon: <AlertIcon className="size-4 shrink-0" />,
  },
} as const;

const ONE_MINUTE_MS = 60_000;

/**
 * An action proposed by the assistant that needs the customer's explicit decision (principle III,
 * ADR 0004). Controlled: the owner moves it through its `phase`. Only its buttons decide, they are
 * enabled only in `waiting`, and an internal latch makes two clicks in one frame one decision.
 * The countdown is computed from `expiresAt` on each tick, so it stays right in a background tab;
 * the digits are hidden from assistive technology, which gets the stable expiry time and one
 * polite warning at one minute. The expiry is essential to the action (WCAG 2.2.1 exception).
 */
export function ApprovalCard({
  title,
  summary,
  description,
  expiresAt,
  approveLabel,
  declineLabel,
  onApprove,
  onDecline,
  onExpire,
  phase,
  outcome,
  error,
  outcomeRef,
  now,
  className,
}: ApprovalCardProps) {
  const ticked = useNow(1000);
  const current = now ?? ticked;
  const deadline = Date.parse(expiresAt);
  const remaining = Number.isNaN(deadline) ? 0 : deadline - current;
  const expired = remaining <= 0;
  const waiting = phase === 'waiting';

  const latch = useRef(false);
  useEffect(() => {
    if (phase === 'waiting') latch.current = false;
  }, [phase]);

  const expiredOnce = useRef(false);
  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);
  useEffect(() => {
    if (!waiting || !expired || expiredOnce.current) return;
    expiredOnce.current = true;
    onExpireRef.current();
  }, [waiting, expired]);

  const decide = (handler: () => void) => () => {
    if (latch.current) return;
    latch.current = true;
    handler();
  };

  const enabled = waiting && !expired;
  const shown = phase === 'closed' ? (outcome ?? APPROVAL_EXPIRED_OUTCOME) : null;
  const lastMinute = waiting && !expired && remaining <= ONE_MINUTE_MS;

  return (
    <section
      aria-label={title}
      className={cn(
        'flex flex-col gap-4 rounded-panel border border-line-strong bg-paper p-5',
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-ink-soft">Proposed by the assistant</p>
        <h3 className="text-lg font-semibold text-ink">{title}</h3>
        {description ? <div className="text-base text-ink">{description}</div> : null}
      </div>
      {summary.length > 0 ? (
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-base">
          {summary.map((item) => (
            <div key={item.label} className="contents">
              <dt className="text-ink-soft">{item.label}</dt>
              <dd className="min-w-0 text-ink">{item.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {phase === 'closed' ? null : (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <ClockIcon className="size-4 shrink-0" />
          <span aria-hidden="true" className="font-semibold text-ink tabular-nums">
            Time left {formatCountdown(remaining)}
          </span>
          <span className="sr-only">
            Expires at <time dateTime={expiresAt}>{formatTime(expiresAt)}</time>
          </span>
        </p>
      )}
      <p role="status" className="sr-only">
        {lastMinute ? 'One minute left to decide.' : ''}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {onApprove ? (
          <Button
            variant="danger"
            disabled={!enabled}
            onClick={decide(onApprove)}
            className="w-full sm:w-auto"
          >
            {approveLabel}
          </Button>
        ) : null}
        <Button
          variant="neutral"
          disabled={!enabled}
          onClick={decide(onDecline)}
          className="w-full sm:w-auto"
        >
          {declineLabel}
        </Button>
      </div>
      {phase === 'failed' && error ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-2 rounded-panel border-l-4 border-brick bg-brick-tint p-4"
        >
          <p className="flex items-start gap-2 font-semibold text-ink">
            <AlertIcon className="mt-px size-5 shrink-0 text-brick-text" />
            {error.text}
          </p>
          {error.reference ? (
            <p className="text-sm text-ink">
              Reference <code className="font-sans select-all">{error.reference}</code>
            </p>
          ) : null}
          {error.onRetry ? (
            <Button variant="outline" onClick={error.onRetry}>
              {error.retryLabel ?? 'Retry'}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div role="status">
        {phase === 'checking' ? (
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            <ClockIcon className="size-4 shrink-0" />
            Checking what happened…
          </p>
        ) : null}
        {shown ? (
          <p
            ref={outcomeRef}
            tabIndex={-1}
            className={cn(
              'flex items-center gap-2 rounded-control px-3 py-2 text-sm font-medium',
              OUTCOME_STYLE[shown.tone].classes,
            )}
          >
            {OUTCOME_STYLE[shown.tone].icon}
            {shown.text}
          </p>
        ) : null}
      </div>
    </section>
  );
}
