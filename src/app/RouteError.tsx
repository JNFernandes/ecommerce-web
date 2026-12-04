import { useEffect } from 'react';
import { isRouteErrorResponse, Link, useRouteError } from 'react-router';
import { ApiError } from '@/shared/api/errors';
import { reportError } from '@/shared/lib/errorReport';
import { logger } from '@/shared/lib/logger';
import { buttonBase, BUTTON_VARIANTS } from '@/shared/ui/buttonStyles';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccessActions, NoAccessState } from '@/shared/ui/NoAccessState';
import { PageTitle } from '@/shared/ui/PageTitle';
import { NotFoundPage } from './pages/NotFoundPage';

/**
 * Error boundary of every route (principle IV): a failing route shows an error state inside the
 * layout instead of a blank page, and the error is logged and reported without personal data.
 */
export function RouteError() {
  const error = useRouteError();
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  // A 403 means "not allowed", not "signed out": the session stays (FR-015) and nothing is broken.
  const forbidden = error instanceof ApiError && error.status === 403;
  const requestId = error instanceof ApiError ? error.requestId : undefined;

  useEffect(() => {
    if (notFound || forbidden) return;
    logger.error('route failed to render', {
      name: error instanceof Error ? error.name : 'NonError',
    });
    reportError('route-boundary', error, requestId);
  }, [error, notFound, forbidden, requestId]);

  if (notFound) return <NotFoundPage />;
  if (forbidden) {
    return (
      <>
        <PageTitle page="No access" />
        <NoAccessState
          headingLevel={1}
          description="Your account can't open this page. If you think it should, ask an administrator."
          actions={<NoAccessActions />}
        />
      </>
    );
  }
  return (
    <>
      <PageTitle page="Something went wrong" />
      <ErrorState
        title="This page couldn't be shown"
        description="Reload the page to try again. If it keeps happening, go back to the home page."
        onRetry={() => {
          window.location.reload();
        }}
        retryLabel="Reload the page"
        requestId={requestId}
      />
      <p className="mt-4">
        <Link to="/" className={`${buttonBase} ${BUTTON_VARIANTS.neutral}`}>
          Go to the home page
        </Link>
      </p>
    </>
  );
}
