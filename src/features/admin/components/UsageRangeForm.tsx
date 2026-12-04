import { useId, useRef, useState, type SyntheticEvent } from 'react';
import { Button } from '@/shared/ui/Button';
import { AlertIcon } from '@/shared/ui/icons';
import { TextField } from '@/shared/ui/TextField';
import {
  APPLY,
  END_DATE,
  RANGE_FORM_LABEL,
  RANGE_HINT,
  RANGE_INVALID,
  RANGE_REFUSED,
  RANGE_REVERSED,
  RANGE_TOO_LONG,
  START_DATE,
} from '../lib/copy';
import { validateRange, type RangeCheck } from '../lib/usageRange';

type Range = { readonly from: string; readonly to: string };
type RangeProblem = Exclude<RangeCheck, { readonly kind: 'ok' }>;

const PROBLEM_MESSAGES: Record<RangeProblem['kind'], string> = {
  reversed: RANGE_REVERSED,
  tooLong: RANGE_TOO_LONG,
  invalid: RANGE_INVALID,
};

export interface UsageRangeFormProps {
  /** The applied range; the draft is seeded from it and re-seeded when it changes. */
  readonly applied: Range;
  /** Called with a valid range only. */
  readonly onApply: (range: Range) => void;
  /** The service refused the applied range: a plain message in the same place as the others. */
  readonly refused?: boolean;
}

/**
 * The AI usage date range (contracts/ui.md "Range form", data-model "RangeDraft"). The draft lives
 * only here; on submit it is checked with `validateRange` and only a valid range reaches
 * `onApply`. A problem shows next to the dates, is announced and moves focus to Start date (or the
 * field that is not a date). Renders only; the page owns the URL.
 */
export function UsageRangeForm({ applied, onApply, refused = false }: UsageRangeFormProps) {
  const [draft, setDraft] = useState<Range>(applied);
  const [seed, setSeed] = useState<Range>(applied);
  const [problem, setProblem] = useState<RangeProblem | null>(null);
  if (seed.from !== applied.from || seed.to !== applied.to) {
    // Derived state, adjusted while rendering: a new applied range (back, forward) re-seeds.
    setSeed(applied);
    setDraft(applied);
    setProblem(null);
  }

  const fromRef = useRef<HTMLInputElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const baseId = useId();
  const hintId = `${baseId}-hint`;
  const messageId = `${baseId}-message`;

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const check = validateRange(draft.from, draft.to);
    if (check.kind === 'ok') {
      setProblem(null);
      onApply(draft);
      return;
    }
    setProblem(check);
    const target = check.kind === 'invalid' && check.field === 'to' ? toRef : fromRef;
    target.current?.focus();
  };

  let message: string | null = null;
  if (problem) message = PROBLEM_MESSAGES[problem.kind];
  else if (refused) message = RANGE_REFUSED;

  const invalidField = (field: 'from' | 'to') =>
    problem !== null && (problem.kind !== 'invalid' || problem.field === field);
  const describedBy = message === null ? hintId : `${hintId} ${messageId}`;

  return (
    <form
      aria-label={RANGE_FORM_LABEL}
      noValidate
      onSubmit={onSubmit}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <TextField
          ref={fromRef}
          type="date"
          label={START_DATE}
          name="from"
          value={draft.from}
          onChange={(event) => {
            setDraft((current) => ({ ...current, from: event.target.value }));
          }}
          aria-describedby={describedBy}
          aria-invalid={invalidField('from') || undefined}
        />
        <TextField
          ref={toRef}
          type="date"
          label={END_DATE}
          name="to"
          value={draft.to}
          onChange={(event) => {
            setDraft((current) => ({ ...current, to: event.target.value }));
          }}
          aria-describedby={describedBy}
          aria-invalid={invalidField('to') || undefined}
        />
        <Button type="submit" variant="outline">
          {APPLY}
        </Button>
      </div>
      <p id={hintId} className="text-sm text-ink-soft">
        {RANGE_HINT}
      </p>
      <div aria-live="polite" aria-atomic="true">
        {message === null ? null : (
          <p id={messageId} className="flex items-start gap-1 text-sm font-medium text-brick-text">
            <AlertIcon className="mt-px size-4 shrink-0" />
            <span>{message}</span>
          </p>
        )}
      </div>
    </form>
  );
}
