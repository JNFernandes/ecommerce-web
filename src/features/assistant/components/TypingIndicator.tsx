import { TYPING } from '../lib/copy';

/**
 * Shown while an answer has no text yet: the words are always there; the dots are decorative and
 * move only when motion is allowed.
 */
export function TypingIndicator() {
  return (
    <p className="flex items-center gap-2 text-sm text-ink-soft">
      <span aria-hidden="true" className="flex items-center gap-1">
        <span className="size-1.5 rounded-full bg-ink-soft motion-safe:animate-pulse" />
        <span className="size-1.5 rounded-full bg-ink-soft motion-safe:animate-pulse motion-safe:delay-150" />
        <span className="size-1.5 rounded-full bg-ink-soft motion-safe:animate-pulse motion-safe:delay-300" />
      </span>
      {TYPING}
    </p>
  );
}
