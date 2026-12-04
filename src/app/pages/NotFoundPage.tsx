import { Link, useNavigate } from 'react-router';
import { useCanGoBack } from '@/shared/lib/useCanGoBack';
import { Button } from '@/shared/ui/Button';
import { buttonBase, BUTTON_VARIANTS } from '@/shared/ui/buttonStyles';
import { PageTitle } from '@/shared/ui/PageTitle';

/**
 * The 404 page: says the page does not exist and offers a way back (principle VII): the home page
 * always, and "Go back" when the tab has an earlier page (specs/008 research R4).
 */
export function NotFoundPage() {
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  return (
    <section className="flex max-w-prose flex-col items-start gap-4">
      <PageTitle page="Page not found" />
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Page not found
      </h1>
      <p className="text-base text-ink-soft">
        The address may be mistyped, or the page has moved. Check the address or go back.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link to="/" className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}>
          Go to the home page
        </Link>
        {canGoBack ? (
          <Button
            variant="neutral"
            onClick={() => {
              void navigate(-1);
            }}
          >
            Go back
          </Button>
        ) : null}
      </div>
    </section>
  );
}
