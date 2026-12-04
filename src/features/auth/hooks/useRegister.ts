import { useMutation } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { RegisterAndSignInError, registerAndSignIn } from '@/shared/api/auth';
import { ApiError } from '@/shared/api/errors';
import { signInUrl } from '@/shared/api/unauthorized';
import { useUiStore } from '@/shared/store/ui';
import { authKeys } from '../authKeys';
import { authErrorReference, registerErrorCopy } from '../authErrors';
import type { RegisterValues } from '../schemas';

export interface UseRegister {
  /** Creates the account and signs in; ignored while a submit is already in flight. */
  readonly submit: (values: RegisterValues) => void;
  readonly isPending: boolean;
  /** The form-level message for the last failure, or `null`. */
  readonly errorCopy: string | null;
  /** The request id to quote with the last failure, when the platform sent one. */
  readonly errorReference: string | undefined;
  /** The last failure was a `409`: the form offers "Sign in" instead. */
  readonly accountMayExist: boolean;
}

/** The register-stage error to show, or `null` (none, or the account was created). */
function registerStageError(error: unknown): unknown {
  if (error instanceof RegisterAndSignInError)
    return error.stage === 'register' ? error.error : null;
  return error;
}

/**
 * Registers and signs in. On success it replaces the page with `destination` (resolved by the
 * page from `returnTo`). If the account was created but signing in failed, it hands off to the
 * sign-in screen with the `accountReady` notice and the email pre-filled, keeping `returnTo`.
 * Never retried; aborted if the page unmounts.
 */
export function useRegister(destination: string, returnTo: string | null): UseRegister {
  const navigate = useNavigate();
  const controller = useRef<AbortController | null>(null);
  // Set synchronously, so a double click before the next render still sends one request.
  const inFlight = useRef(false);

  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  const { mutate, isPending, error } = useMutation({
    mutationKey: authKeys.register(),
    mutationFn: (values: RegisterValues) => {
      const current = new AbortController();
      controller.current = current;
      return registerAndSignIn(values, current.signal);
    },
    onSuccess: () => {
      void navigate(destination, { replace: true });
    },
    onError: (failure, values) => {
      if (!(failure instanceof RegisterAndSignInError) || failure.stage !== 'signIn') return;
      if (failure.error.messageKey === 'aborted') return;
      useUiStore.getState().setSignInNotice({ kind: 'accountReady', email: values.email.trim() });
      void navigate(signInUrl(returnTo ?? '/'), { replace: true });
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  const submit = useCallback(
    (values: RegisterValues) => {
      if (inFlight.current) return;
      inFlight.current = true;
      mutate(values);
    },
    [mutate],
  );

  const shown = registerStageError(error);
  return {
    submit,
    isPending,
    errorCopy: registerErrorCopy(shown),
    errorReference: authErrorReference(shown),
    accountMayExist: shown instanceof ApiError && shown.messageKey === 'conflict',
  };
}
