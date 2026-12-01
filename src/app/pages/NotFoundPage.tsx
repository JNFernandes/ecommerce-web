import { Link } from 'react-router';
import { buttonBase, BUTTON_VARIANTS } from '@/shared/ui/buttonStyles';

/** The 404 page: says the page does not exist and offers a way back (principle VII). */
export function NotFoundPage() {
  return (
    <section className="flex max-w-prose flex-col items-start gap-4">
      <title>Page not found</title>
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Page not found
      </h1>
      <p className="text-base text-ink-soft">
        The address may be mistyped, or the page has moved. Check the address or go back to the home
        page.
      </p>
      <Link to="/" className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}>
        Go to the home page
      </Link>
    </section>
  );
}
