import { z } from 'zod';

/** Email as every auth form takes it: trimmed, then a well-formed address (data-model.md). */
const emailField = z
  .string()
  .trim()
  .min(1, 'Enter your email address')
  .pipe(z.email('Enter an email address like name@example.com'));

/**
 * The sign-in form (research R11). The email is trimmed; the password is sent exactly as typed,
 * spaces included, and only has to be present.
 */
export const signInSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Enter your password'),
});

/** What the sign-in form holds while the person types. */
export type SignInFormValues = z.input<typeof signInSchema>;
/** What a valid sign-in form submits. */
export type SignInValues = z.output<typeof signInSchema>;

/**
 * The register form (research R11). Name and email are trimmed; the password is sent as typed,
 * 10–128 characters and not the email in any case (a superset of Identity's own check, so it
 * never answers `400` for it).
 */
export const registerSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter your name').max(100, 'Use 100 characters or fewer'),
    email: emailField,
    password: z
      .string()
      .min(10, 'Use at least 10 characters')
      .max(128, 'Use 128 characters or fewer'),
  })
  .refine((values) => values.password.toLowerCase() !== values.email.toLowerCase(), {
    path: ['password'],
    error: "Choose a password that isn't your email",
  });

/** What the register form holds while the person types. */
export type RegisterFormValues = z.input<typeof registerSchema>;
/** What a valid register form submits. */
export type RegisterValues = z.output<typeof registerSchema>;
