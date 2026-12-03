import type { ReactNode, SVGProps } from 'react';

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'>;

/** Decorative 20px line icons. Always hidden from assistive technology: pair them with text. */
function Icon({ children, className, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className}
      {...props}
    >
      {children}
    </svg>
  );
}

export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 10.5l3.5 3.5 7.5-8" />
  </Icon>
);

export const CrossIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />
  </Icon>
);

export const AlertIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="7.25" />
    <path d="M10 6v4.5M10 13.75v.01" />
  </Icon>
);

export const InfoIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="7.25" />
    <path d="M10 9v4.75M10 6.25v.01" />
  </Icon>
);

export const SearchIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="9" cy="9" r="5.25" />
    <path d="M13 13l3.5 3.5" />
  </Icon>
);

export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 4.5v11M4.5 10h11" />
  </Icon>
);

export const MinusIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 10h11" />
  </Icon>
);

export const BellIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M5.5 13.5V9a4.5 4.5 0 019 0v4.5l1.25 1.5H4.25z" />
    <path d="M8.25 17h3.5" />
  </Icon>
);

export const CartIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M2.75 3.5h2l1.75 9h8.5l1.5-6.5H5.5" />
    <circle cx="7.5" cy="16" r="1" />
    <circle cx="14" cy="16" r="1" />
  </Icon>
);

export const ChatIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3.5 4.5h13v9h-7l-3.5 3v-3H3.5z" />
  </Icon>
);

export const ClockIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="10" cy="10" r="7.25" />
    <path d="M10 6v4l2.5 1.5" />
  </Icon>
);

/** A returning arrow: money sent back (Payment refunded). */
export const RefundIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 8.5a6 6 0 111.25 5.5" />
    <path d="M4.25 4.5v4h4" />
  </Icon>
);

export const SquareIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="5.5" y="5.5" width="9" height="9" rx="1.5" fill="currentColor" />
  </Icon>
);

export const LockIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="4.25" y="9" width="11.5" height="8" rx="1.5" />
    <path d="M6.75 9V6.5a3.25 3.25 0 016.5 0V9M10 12.25v1.5" />
  </Icon>
);

export const ArrowLeftIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M15.5 10h-11M9 5.5L4.5 10 9 14.5" />
  </Icon>
);

export const ChevronLeftIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 5l-5 5 5 5" />
  </Icon>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M8 5l5 5-5 5" />
  </Icon>
);

/** Four-pointed sparkle: the assistant (the header's "Ask assistant" link). */
export const SparkIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 3.5c.5 3.5 1.5 5 6.5 6.5-5 1.5-6 3-6.5 6.5-.5-3.5-1.5-5-6.5-6.5 5-1.5 6-3 6.5-6.5z" />
  </Icon>
);

/** A rounded square outline: stop the answer being written. */
export const StopIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="5.5" y="5.5" width="9" height="9" rx="1.5" />
  </Icon>
);

/** A paper plane: send the message. */
export const SendIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3.5 10l13-6-4.5 13-2.5-5.5z" />
    <path d="M9.5 11.5L16.5 4" />
  </Icon>
);
