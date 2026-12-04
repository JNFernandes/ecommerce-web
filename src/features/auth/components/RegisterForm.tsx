import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import { Alert } from '@/shared/ui/Alert';
import { Button } from '@/shared/ui/Button';
import { TextField } from '@/shared/ui/TextField';
import { registerSchema, type RegisterFormValues, type RegisterValues } from '../schemas';

export interface RegisterFormProps {
  readonly onSubmit: (values: RegisterValues) => void;
  readonly isPending: boolean;
  /** The form-level message of the last failure, or `null`. */
  readonly errorCopy: string | null;
  /** The request id to quote with the failure, when there is one. */
  readonly errorReference?: string | undefined;
  /** The last failure was a `409`: offer "Sign in" in the message. */
  readonly accountMayExist: boolean;
  /** The "Sign in" links, carrying the current `returnTo` unchanged. */
  readonly signInHref: string;
}

const LINK = 'font-semibold text-spruce underline';

function Reference({ id }: { readonly id: string }) {
  return (
    <p>
      Reference: <code className="font-sans select-all">{id}</code>
    </p>
  );
}

/**
 * The register form (contracts/ui.md, research R11). Validates on blur and on submit, never per
 * keystroke; on an invalid submit focus moves to the first invalid field and nothing is sent. A
 * failure is shown in a focused alert; for a `409` it offers to sign in instead.
 */
export function RegisterForm({
  onSubmit,
  isPending,
  errorCopy,
  errorReference,
  accountMayExist,
  signInHref,
}: RegisterFormProps) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues, unknown, RegisterValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onBlur',
    reValidateMode: 'onBlur',
    shouldFocusError: true,
    defaultValues: { name: '', email: '', password: '' },
  });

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
          {accountMayExist ? (
            <>
              <p>
                <Link to={signInHref} className={LINK}>
                  Sign in
                </Link>
              </p>
              <p>Or use another email.</p>
            </>
          ) : null}
        </Alert>
      ) : null}
      <TextField
        label="Name"
        autoComplete="name"
        error={errors.name?.message}
        {...register('name')}
      />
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
        autoComplete="new-password"
        hint="At least 10 characters."
        error={errors.password?.message}
        {...register('password')}
      />
      <Button type="submit" disabled={isPending} className="w-full">
        {isPending ? 'Creating account…' : 'Create account'}
      </Button>
      <p className="text-sm text-ink-soft">
        Already have an account?{' '}
        <Link to={signInHref} className={LINK}>
          Sign in
        </Link>
      </p>
    </form>
  );
}
