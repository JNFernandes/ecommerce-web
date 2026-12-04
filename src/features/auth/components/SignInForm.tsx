import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { TextField } from '@/shared/ui/TextField';
import { signInSchema, type SignInFormValues, type SignInValues } from '../schemas';

export interface SignInFormProps {
  readonly onSubmit: (values: SignInValues) => void;
  readonly isPending: boolean;
  /** The form-level message of the last failure, or `null`. */
  readonly errorCopy: string | null;
  /** The request id to quote with the failure, when there is one. */
  readonly errorReference?: string | undefined;
  /** The "Create an account" link, carrying the current `returnTo` unchanged. */
  readonly registerHref: string;
  /** Pre-fills the email (after registering, when the automatic sign-in failed). */
  readonly defaultEmail?: string;
}

function Reference({ id }: { readonly id: string }) {
  return (
    <p>
      Reference: <code className="font-sans select-all">{id}</code>
    </p>
  );
}

/**
 * The sign-in form (contracts/ui.md, research R11). Validates on blur and on submit, never per
 * keystroke; on an invalid submit focus moves to the first invalid field and nothing is sent. A
 * failed sign-in keeps the email, clears the password and focuses the message.
 */
export function SignInForm({
  onSubmit,
  isPending,
  errorCopy,
  errorReference,
  registerHref,
  defaultEmail = '',
}: SignInFormProps) {
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<SignInFormValues, unknown, SignInValues>({
    resolver: zodResolver(signInSchema),
    mode: 'onBlur',
    reValidateMode: 'onBlur',
    shouldFocusError: true,
    defaultValues: { email: defaultEmail, password: '' },
  });

  useEffect(() => {
    if (errorCopy !== null) setValue('password', '');
  }, [errorCopy, setValue]);

  const showError = errorCopy !== null && !isPending;

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      className="flex flex-col gap-5"
    >
      {showError ? (
        <Alert tone="danger" title={errorCopy} autoFocus>
          {errorReference ? <Reference id={errorReference} /> : null}
        </Alert>
      ) : null}
      <TextField
        label="Email"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="current-password"
        error={errors.password?.message}
        {...register('password')}
      />
      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? 'Signing in…' : 'Sign in'}
      </Button>
      <p className="text-sm text-ink-soft">
        New here?{' '}
        <Link to={registerHref} className="font-semibold text-spruce underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
