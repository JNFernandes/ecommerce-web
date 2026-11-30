import type { ComponentProps } from 'react';
import { cn } from '@/shared/lib/cn';
import { BUTTON_VARIANTS, buttonBase, type ButtonVariant } from './buttonStyles';

export type { ButtonVariant } from './buttonStyles';

export interface ButtonProps extends ComponentProps<'button'> {
  readonly variant?: ButtonVariant;
}

/**
 * The action primitive. Says what happens ("Place order"); at least 44×44 px; `type="button"`
 * unless set. Variants: primary, outline, neutral and danger (destructive actions).
 */
export function Button({ variant = 'primary', className, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(buttonBase, BUTTON_VARIANTS[variant], className)}
      {...props}
    />
  );
}
