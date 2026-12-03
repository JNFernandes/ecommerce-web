import type { JSX } from 'react';
import { BellIcon, CartIcon, InfoIcon, SearchIcon, SparkIcon } from '@/shared/ui/icons';
import { toolChipText, type ToolLabel } from '../lib/tools';

const ICONS: Readonly<Record<ToolLabel, JSX.Element>> = {
  orders: <CartIcon className="size-4 shrink-0" />,
  products: <SearchIcon className="size-4 shrink-0" />,
  notifications: <BellIcon className="size-4 shrink-0" />,
  cancellation: <SparkIcon className="size-4 shrink-0" />,
  other: <InfoIcon className="size-4 shrink-0" />,
};

export interface ToolChipProps {
  readonly label: ToolLabel;
}

/**
 * What the assistant looked up, in plain words (research R13): never the tool's name, its
 * arguments or its result. Not interactive.
 */
export function ToolChip({ label }: ToolChipProps) {
  return (
    <li className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-bone px-3 text-sm text-ink-soft">
      {ICONS[label]}
      {toolChipText(label)}
    </li>
  );
}
