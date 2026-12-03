import type { ReactNode } from 'react';
import { EXPLANATION_LABEL } from '@/shared/lib/orders';

export interface AssistantExplanationProps {
  /** Text the assistant wrote; always rendered as a text node, never as markup. */
  readonly text: string;
  /** Renders the label as a heading of this level; a plain paragraph otherwise. */
  readonly headingLevel?: 2 | 3;
  /** Actions inside the block, e.g. a "View order" link. */
  readonly children?: ReactNode;
}

/**
 * Text written by the assistant, under the label "Written by the assistant from the order events"
 * (principle III transparency). The one block for the order page and the notification detail
 * (specs/005-notifications R12), so the two can never drift apart. The text keeps its line breaks,
 * wraps at about 65 characters and breaks long words.
 */
export function AssistantExplanation({ text, headingLevel, children }: AssistantExplanationProps) {
  const Label = headingLevel === 2 ? 'h2' : headingLevel === 3 ? 'h3' : 'p';
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-panel bg-spruce-tint p-4">
      <Label className="text-sm font-semibold text-ink">{EXPLANATION_LABEL}</Label>
      <p className="max-w-prose text-base break-words whitespace-pre-line text-ink">{text}</p>
      {children}
    </div>
  );
}
