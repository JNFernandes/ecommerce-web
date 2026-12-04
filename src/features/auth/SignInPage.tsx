import { useSearchParams } from 'react-router';
import { REGISTER_PATH } from '@/shared/api/unauthorized';
import { safeReturnPath } from '@/shared/lib/returnPath';
import type { SignInNotice } from '@/shared/store/ui';
import { Alert } from '@/shared/ui/Alert';
import { PageTitle } from '@/shared/ui/PageTitle';
import { SignInForm } from './components/SignInForm';
import { useSignIn } from './hooks/useSignIn';
import { useSignInNotice } from './hooks/useSignInNotice';

export interface SignInPageProps {
  /**
   * Turns the raw `returnTo` into where to land after signing in. The app passes its route-aware
   * resolver (unknown paths → `/`); the default only rejects unsafe paths.
   */
  readonly resolveReturnPath?: (candidate: string | null) => string;
}

const NOTICE_COPY: Record<SignInNotice['kind'], string> = {
  sessionEnded: 'Your session ended. Sign in to continue.',
  accountReady: 'Your account is ready. Sign in to continue.',
};

/**
 * `/sign-in`: the sign-in screen (contracts/ui.md). A pending notice (session ended, account
 * ready) shows once, announced politely; focus stays on the heading.
 */
export function SignInPage({ resolveReturnPath = safeReturnPath }: SignInPageProps) {
  const [params] = useSearchParams();
  const notice = useSignInNotice();
  const returnTo = params.get('returnTo');
  const { submit, isPending, errorCopy, errorReference } = useSignIn(resolveReturnPath(returnTo));
  const registerHref =
    returnTo === null ? REGISTER_PATH : `${REGISTER_PATH}?returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <section className="mx-auto flex w-full max-w-md flex-col gap-6">
      <PageTitle page="Sign in" />
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Sign in
      </h1>
      {notice ? <Alert tone="info" title={NOTICE_COPY[notice.kind]} /> : null}
      <SignInForm
        onSubmit={submit}
        isPending={isPending}
        errorCopy={errorCopy}
        errorReference={errorReference}
        registerHref={registerHref}
        defaultEmail={notice?.kind === 'accountReady' ? notice.email : ''}
      />
    </section>
  );
}
