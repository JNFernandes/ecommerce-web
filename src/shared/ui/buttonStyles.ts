export type ButtonVariant = 'primary' | 'outline' | 'neutral' | 'danger';

/** Colour classes per variant; `buttonBase + BUTTON_VARIANTS[v]` styles a link as a button. */
export const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-spruce text-paper hover:bg-spruce-hover border-transparent',
  outline: 'bg-paper text-spruce border-spruce hover:bg-spruce-tint',
  neutral: 'bg-paper text-ink border-ink-soft hover:bg-bone',
  danger: 'bg-brick text-paper border-transparent hover:bg-brick-text',
};

/** Base classes shared by every button-shaped control (also used for link buttons). */
export const buttonBase =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control border px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:border-line disabled:bg-line disabled:text-ink-soft';
