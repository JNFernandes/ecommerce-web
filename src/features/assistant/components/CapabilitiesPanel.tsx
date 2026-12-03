import { useId } from 'react';
import { cn } from '@/shared/lib/cn';
import { CheckIcon } from '@/shared/ui/icons';
import { CAPABILITIES, CAPABILITIES_TITLE } from '../lib/copy';

export interface CapabilitiesPanelProps {
  readonly className?: string;
}

/** "What it can do": the side column of the assistant page (contracts/ui.md "Layout"). */
export function CapabilitiesPanel({ className }: CapabilitiesPanelProps) {
  const titleId = useId();
  return (
    <aside
      aria-labelledby={titleId}
      className={cn('flex flex-col gap-3 rounded-panel border border-line bg-paper p-5', className)}
    >
      <h2 id={titleId} className="text-lg font-semibold text-ink">
        {CAPABILITIES_TITLE}
      </h2>
      <ul className="flex flex-col gap-2 text-sm text-ink">
        {CAPABILITIES.map((text) => (
          <li key={text} className="flex items-start gap-2">
            <CheckIcon className="mt-px size-4 shrink-0 text-spruce" />
            {text}
          </li>
        ))}
      </ul>
    </aside>
  );
}
