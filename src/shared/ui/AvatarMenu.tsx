import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

export interface AvatarMenuItem {
  readonly label: string;
  readonly onSelect: () => void;
}

export interface AvatarMenuProps {
  /** Shown on the button, e.g. "AL". */
  readonly initials: string;
  /** The person's name: names the button and the menu, shown at its top (not an item). */
  readonly name: string;
  readonly items: readonly AvatarMenuItem[];
}

/**
 * The account menu button (WAI-ARIA menu button pattern). Enter, Space and ArrowDown open it on
 * the first item, ArrowUp on the last; arrows wrap, Home and End jump; Escape closes and returns
 * focus to the button; Tab and a click outside close it. Items use a roving `tabIndex`.
 */
export function AvatarMenu({ initials, name, items }: AvatarMenuProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();
  const nameId = useId();
  const last = items.length - 1;

  useEffect(() => {
    if (open) itemRefs.current[active]?.focus();
  }, [open, active]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && container.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  const openAt = (index: number) => {
    setActive(index);
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      openAt(0);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      openAt(last);
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, () => number> = {
      ArrowDown: () => (active >= last ? 0 : active + 1),
      ArrowUp: () => (active <= 0 ? last : active - 1),
      Home: () => 0,
      End: () => last,
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setActive(move());
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      // Focus goes back to the button first, so Tab continues from it to the next control.
      close();
    }
  };

  return (
    <div ref={container} className="relative">
      <button
        ref={button}
        type="button"
        // The name contains the visible initials (WCAG 2.5.3 label in name), so voice control users
        // can say what they see.
        aria-label={`Account menu for ${name}, initials ${initials}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => {
          if (open) setOpen(false);
          else openAt(0);
        }}
        onKeyDown={onButtonKeyDown}
        className="inline-flex size-11 items-center justify-center rounded-full bg-spruce text-sm font-semibold text-paper hover:bg-spruce-hover"
      >
        <span aria-hidden="true">{initials}</span>
      </button>
      {open ? (
        <div className="absolute top-full right-0 z-40 mt-2 w-64 rounded-panel border border-line bg-paper py-2 shadow-md">
          <p id={nameId} className="truncate px-4 pt-1 pb-2 text-sm font-semibold text-ink">
            {name}
          </p>
          <div
            id={menuId}
            role="menu"
            tabIndex={-1}
            aria-labelledby={nameId}
            onKeyDown={onMenuKeyDown}
            className="flex flex-col border-t border-line pt-1"
          >
            {items.map((item, index) => (
              <button
                key={item.label}
                ref={(node) => {
                  itemRefs.current[index] = node;
                }}
                type="button"
                role="menuitem"
                tabIndex={index === active ? 0 : -1}
                onClick={() => {
                  close();
                  item.onSelect();
                }}
                className="flex min-h-11 w-full items-center px-4 text-left text-sm font-semibold text-ink hover:bg-bone"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
