import { PageTitle } from '@/shared/ui/PageTitle';
import { DemoStep } from './components/DemoStep';
import {
  ACCOUNTS_HEADING,
  CUSTOMER_NOTE,
  DEMO_ACCOUNTS,
  DEMO_STEPS,
  INTRO,
  PAGE_TITLE,
  PASSWORDS_NOTE,
  STEPS_LABEL,
} from './copy';

/**
 * The public demo guide at `/demo`, built only in demo mode (specs/008 research R9). Static
 * content: no server state, no store, and the same for everyone, signed in or not.
 */
export function DemoPage() {
  return (
    <section className="flex max-w-prose flex-col gap-6">
      <PageTitle page={PAGE_TITLE} />
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        {PAGE_TITLE}
      </h1>
      <p className="text-base text-ink">{INTRO}</p>
      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink">{ACCOUNTS_HEADING}</h2>
        <dl className="grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
          {DEMO_ACCOUNTS.map((account) => (
            <div key={account.email} className="contents">
              <dt className="font-semibold text-ink">{account.role}</dt>
              <dd className="mb-2 break-words text-ink-soft sm:mb-0">
                {account.email}
                {account.role === 'Customer' ? ` ${CUSTOMER_NOTE}` : null}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-base text-ink-soft">{PASSWORDS_NOTE}</p>
      </div>
      <ol aria-label={STEPS_LABEL} className="flex flex-col gap-4">
        {DEMO_STEPS.map((step) => (
          <DemoStep key={step.order} step={step} />
        ))}
      </ol>
    </section>
  );
}
