import type { SessionProfile } from '@/shared/store/session';
import { ApiError } from '../errors';
import { register } from '../services/identity';
import { signIn } from './signIn';

/** What a person types on the register form. */
export interface RegisterInput {
  readonly name: string;
  readonly email: string;
  readonly password: string;
}

/** Which step failed: creating the account, or signing in to it afterwards. */
export type RegisterStage = 'register' | 'signIn';

/**
 * A failed `registerAndSignIn`. At `register` no account was created (show the error on the
 * form); at `signIn` the account exists but no session started (hand off to the sign-in screen).
 */
export class RegisterAndSignInError extends Error {
  override readonly name = 'RegisterAndSignInError';
  readonly stage: RegisterStage;
  readonly error: ApiError;

  constructor(stage: RegisterStage, error: ApiError) {
    super(`registerAndSignIn failed at ${stage}: ${error.code}`);
    this.stage = stage;
    this.error = error;
  }
}

function asApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  return new ApiError({ status: 0, code: 'UNEXPECTED', messageKey: 'server' });
}

/**
 * Registers (`POST /auth/register`), then signs in with the same credentials
 * (contracts/session-module.md). Name and email are trimmed; the password is sent as typed.
 * Resolves with the confirmed profile; rejects with `RegisterAndSignInError`. Never retried; if
 * `signal` aborts first, no session starts.
 */
export async function registerAndSignIn(
  input: RegisterInput,
  signal?: AbortSignal,
): Promise<SessionProfile> {
  const email = input.email.trim();
  try {
    await register({ email, name: input.name.trim(), password: input.password }, signal);
  } catch (error) {
    throw new RegisterAndSignInError('register', asApiError(error));
  }
  try {
    return await signIn({ email, password: input.password }, signal);
  } catch (error) {
    throw new RegisterAndSignInError('signIn', asApiError(error));
  }
}
