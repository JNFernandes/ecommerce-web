import type { JSX } from 'react';
import { cn } from '@/shared/lib/cn';
import { kindWord, type NotificationKind } from '@/shared/lib/notifications';
import { ChatIcon, CheckIcon, ClockIcon, CrossIcon, InfoIcon, RefundIcon } from '@/shared/ui/icons';

const ICONS: Record<
  NotificationKind,
  { readonly Icon: (p: { className?: string }) => JSX.Element; readonly tone: string }
> = {
  received: { Icon: ClockIcon, tone: 'text-amber-text' },
  confirmed: { Icon: CheckIcon, tone: 'text-spruce' },
  cancelled: { Icon: CrossIcon, tone: 'text-brick-text' },
  refunded: { Icon: RefundIcon, tone: 'text-spruce' },
  explanation: { Icon: ChatIcon, tone: 'text-ink-soft' },
  unknown: { Icon: InfoIcon, tone: 'text-ink-soft' },
};

export interface NotificationTypeLabelProps {
  readonly kind: NotificationKind;
  readonly className?: string;
}

/**
 * A notification's type as icon + word (research R10, FR-020): the icon is decorative and
 * coloured from the status tokens, the word is text, so meaning never relies on colour.
 */
export function NotificationTypeLabel({ kind, className }: NotificationTypeLabelProps) {
  const { Icon, tone } = ICONS[kind];
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <Icon className={cn('size-5 shrink-0', tone)} />
      <span>{kindWord(kind)}</span>
    </span>
  );
}
