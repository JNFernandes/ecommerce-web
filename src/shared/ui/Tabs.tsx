import { useRef, type KeyboardEvent } from 'react';
import { cn } from '@/shared/lib/cn';
import { tabIdOf } from './tabIds';

export interface TabItem {
  readonly id: string;
  readonly label: string;
}

export interface TabsProps {
  /** Accessible name of the tab list, e.g. "Filter orders". */
  readonly label: string;
  readonly tabs: readonly TabItem[];
  /** The id of the selected tab. */
  readonly selected: string;
  readonly onSelect: (id: string) => void;
  /** The id of the `role="tabpanel"` element the tabs control (rendered by the caller). */
  readonly panelId: string;
  readonly className?: string;
}

/**
 * A WAI-ARIA tab list with automatic activation: one tab stop (the selected tab); Arrow Left and
 * Arrow Right move and select, wrapping at the ends; Home and End go to the first and last tab.
 * The caller renders the panel (`role="tabpanel"`, `id={panelId}`). Each tab is at least 44 px
 * high; the selected tab has a spruce underline, a tint and a heavier weight, never colour alone.
 */
export function Tabs({ label, tabs, selected, onSelect, panelId, className }: TabsProps) {
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const go = (index: number) => {
    const count = tabs.length;
    const target = tabs[((index % count) + count) % count];
    if (!target) return;
    onSelect(target.id);
    refs.current.get(target.id)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: tabs.length - 1,
    };
    const next = moves[event.key];
    if (next === undefined) return;
    event.preventDefault();
    go(next);
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn('flex overflow-x-auto border-b border-line', className)}
    >
      {tabs.map((tab, index) => {
        const isSelected = tab.id === selected;
        return (
          <button
            key={tab.id}
            ref={(element) => {
              if (element) refs.current.set(tab.id, element);
              else refs.current.delete(tab.id);
            }}
            type="button"
            role="tab"
            id={tabIdOf(panelId, tab.id)}
            aria-selected={isSelected}
            aria-controls={panelId}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => {
              onSelect(tab.id);
            }}
            onKeyDown={(event) => {
              onKeyDown(event, index);
            }}
            className={cn(
              '-mb-px inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center border-b-2 px-3 text-sm transition-colors',
              isSelected
                ? 'border-spruce bg-spruce-tint font-semibold text-ink'
                : 'border-transparent font-medium text-ink-soft hover:bg-bone hover:text-ink',
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
