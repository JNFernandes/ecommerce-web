import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { formatTime } from '@/shared/lib/time';
import { Button } from './Button';
import { AlertIcon, CheckIcon, ClockIcon, InfoIcon } from './icons';

export interface ApprovalSummaryItem {
  readonly label: string;
  readonly value: ReactNode;
}

/** How a decided card ended. `neutral` covers declined and expired: never shown as an error. */
export interface ApprovalOutcome {
  readonly tone: 'done' | 'neutral' | 'failed';
  readonly text: string;
}

export interface ApprovalCardProps {
  /** Names the action and its target, e.g. "Cancel order 3f2a…". */
  readonly title: string;
  /** The exact details from the `approval.required` event. */
  readonly summary: readonly ApprovalSummaryItem[];
  /** ISO 8601 expiry from the event. */
  readonly expiresAt: string;
  /** The destructive action, e.g. "Cancel order". */
  readonly approveLabel: string;
  /** The neutral choice, e.g. "Keep order". */
  readonly declineLabel: string;
  readonly onApprove: () => void;
  readonly onDecline: () => void;
  /** Set once the decision is known (or `approval.resolved` arrived); closes the card. */
  readonly outcome?: ApprovalOutcome | undefined;
  /** Clock, injectable for tests. */
  readonly now?: () => number;
  readonly className?: string;
}

const OUTCOME_STYLE = {
  done: { classes: 'bg-spruce-tint text-spruce', icon: <CheckIcon className="size-4" /> },
  neutral: { classes: 'bg-bone text-ink', icon: <InfoIcon className="size-4" /> },
  failed: { classes: 'bg-brick-tint text-brick-text', icon: <AlertIcon className="size-4" /> },
} as const;

const EXPIRED: ApprovalOutcome = { tone: 'neutral', text: 'Not approved: this request expired.' };

function useExpired(expiresAt: string, now: () => number): boolean {
  const deadline = new Date(expiresAt).getTime();
  const [expired, setExpired] = useState(() => !(deadline > now()));
  useEffect(() => {
    if (expired) return undefined;
    const timer = setTimeout(
      () => {
        setExpired(true);
      },
      Math.min(deadline - now(), 2_147_483_647),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [deadline, expired, now]);
  return expired;
}

/**
 * An action proposed by the assistant that needs the customer's explicit decision (principle
 * III, ADR 0004). Shows what will happen and when the request expires; only its buttons decide.
 * Single use: after a click, the expiry or an outcome, both buttons are disabled for good.
 */
export function ApprovalCard({
  title,
  summary,
  expiresAt,
  approveLabel,
  declineLabel,
  onApprove,
  onDecline,
  outcome,
  now = Date.now,
  className,
}: ApprovalCardProps) {
  const [decided, setDecided] = useState(false);
  const expired = useExpired(expiresAt, now);
  const closed = decided || expired || outcome !== undefined;
  const shown = outcome ?? (expired && !decided ? EXPIRED : undefined);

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
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-base">
        {summary.map((item) => (
          <div key={item.label} className="contents">
            <dt className="text-ink-soft">{item.label}</dt>
            <dd className="text-ink">{item.value}</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-center gap-2 text-sm text-ink-soft">
        <ClockIcon className="size-4" />
        <span>
          {expired ? 'Expired at ' : 'Expires at '}
          <time dateTime={expiresAt}>{formatTime(expiresAt)}</time>
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="danger"
          disabled={closed}
          onClick={() => {
            setDecided(true);
            onApprove();
          }}
        >
          {approveLabel}
        </Button>
        <Button
          variant="neutral"
          disabled={closed}
          onClick={() => {
            setDecided(true);
            onDecline();
          }}
        >
          {declineLabel}
        </Button>
      </div>
      <div role="status" aria-live="polite">
        {shown ? (
          <p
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
