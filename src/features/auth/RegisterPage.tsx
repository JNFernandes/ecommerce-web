import { useSearchParams } from 'react-router';
import { SIGN_IN_PATH } from '@/shared/api/unauthorized';
import { safeReturnPath } from '@/shared/lib/returnPath';
import { PageTitle } from '@/shared/ui/PageTitle';
import { RegisterForm } from './components/RegisterForm';
import { useRegister } from './hooks/useRegister';

export interface RegisterPageProps {
  /**
   * Turns the raw `returnTo` into where to land after registering. The app passes its route-aware
   * resolver (unknown paths → `/`); the default only rejects unsafe paths.
   */
  readonly resolveReturnPath?: (candidate: string | null) => string;
}

/** `/register`: create an account and sign in to it (contracts/ui.md). */
export function RegisterPage({ resolveReturnPath = safeReturnPath }: RegisterPageProps) {
  const [params] = useSearchParams();
  const returnTo = params.get('returnTo');
  const { submit, isPending, errorCopy, errorReference, accountMayExist } = useRegister(
    resolveReturnPath(returnTo),
    returnTo,
  );
  const signInHref =
    returnTo === null ? SIGN_IN_PATH : `${SIGN_IN_PATH}?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageTitle page="Create an account" />
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Create an account
      </h1>
      <RegisterForm
        onSubmit={submit}
        isPending={isPending}
        errorCopy={errorCopy}
        errorReference={errorReference}
        accountMayExist={accountMayExist}
        signInHref={signInHref}
      />
    </section>
  );
}
