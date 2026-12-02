import type { Ref } from 'react';
import { Link } from 'react-router';
import { BUTTON_VARIANTS, buttonBase } from '@/shared/ui/buttonStyles';
import { EmptyState } from '@/shared/ui/EmptyState';

export interface CartEmptyProps {
  /** The heading, which takes focus after the last line is removed. */
  readonly headingRef?: Ref<HTMLHeadingElement>;
}

/** The empty cart (contracts/ui.md `/cart` "empty"): what it is for and a way back to the shop. */
export function CartEmpty({ headingRef }: CartEmptyProps) {
  return (
    <EmptyState
      title="Your cart is empty"
      description="Find something you like in the shop."
      headingRef={headingRef}
      action={
        <Link to="/" className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}>
          Go to the shop
        </Link>
      }
    />
  );
}
