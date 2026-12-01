import { cn } from '@/shared/lib/cn';

export interface ProductPlateProps {
  /** Product name; its initials fill the plate. */
  readonly name: string;
  /** Neutral instead of spruce, for a product that cannot be bought right now (sold out). */
  readonly dimmed?: boolean;
  readonly className?: string;
}

/** Up to two initials from the product name, e.g. "Wireless Mouse" -> "WM". */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
}

/**
 * Placeholder image for a product (`TODO(IMAGES)`: Inventory documents no image field). It is
 * decorative and hidden from assistive technology: the product name is always shown as text.
 */
export function ProductPlate({ name, dimmed = false, className }: ProductPlateProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex aspect-square w-full items-center justify-center rounded-image text-3xl font-semibold select-none',
        // Dimmed swaps to the neutral pair rather than lowering opacity, so the initials keep
        // AA contrast (ink-soft on bone ≈ 6.6:1).
        dimmed ? 'border border-line bg-bone text-ink-soft' : 'bg-spruce-tint text-spruce',
        className,
      )}
    >
      {initials(name) || '—'}
    </div>
  );
}
