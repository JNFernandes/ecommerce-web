import { useState, type ReactNode } from 'react';
import { BRAND } from '@/shared/lib/brand';
import { Alert } from '@/shared/ui/Alert';
import { ApprovalCard } from '@/shared/ui/ApprovalCard';
import { AssistantExplanation } from '@/shared/ui/AssistantExplanation';
import { AppHeader } from '@/shared/ui/AppHeader';
import { AvatarMenu } from '@/shared/ui/AvatarMenu';
import { BarChart } from '@/shared/ui/BarChart';
import { Button } from '@/shared/ui/Button';
import { BUTTON_VARIANTS, buttonBase } from '@/shared/ui/buttonStyles';
import { Checkbox } from '@/shared/ui/Checkbox';
import { Dialog } from '@/shared/ui/Dialog';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccessActions, NoAccessState } from '@/shared/ui/NoAccessState';
import { OfflineBanner } from '@/shared/ui/OfflineBanner';
import { PageTitle } from '@/shared/ui/PageTitle';
import { OrderRail } from '@/shared/ui/OrderRail';
import { Pagination } from '@/shared/ui/Pagination';
import { ProductPlate } from '@/shared/ui/ProductPlate';
import { QuantityStepper } from '@/shared/ui/QuantityStepper';
import { SearchField } from '@/shared/ui/SearchField';
import { Select } from '@/shared/ui/Select';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { StatTile } from '@/shared/ui/StatTile';
import { StatusBadge } from '@/shared/ui/StatusBadge';
import { StockBadge } from '@/shared/ui/StockBadge';
import { tabIdOf } from '@/shared/ui/tabIds';
import { Tabs } from '@/shared/ui/Tabs';
import { TableScroll } from '@/shared/ui/TableScroll';
import { TextField } from '@/shared/ui/TextField';
import { Toast } from '@/shared/ui/Toast';
import { UpdatingIndicator } from '@/shared/ui/UpdatingIndicator';
import {
  ChatIcon,
  CheckIcon,
  ClockIcon,
  CrossIcon,
  InfoIcon,
  RefundIcon,
  SendIcon,
  SparkIcon,
  StopIcon,
} from '@/shared/ui/icons';

const TOKENS = [
  ['bone', 'bg-bone'],
  ['paper', 'bg-paper'],
  ['ink', 'bg-ink'],
  ['ink-soft', 'bg-ink-soft'],
  ['line', 'bg-line'],
  ['line-strong', 'bg-line-strong'],
  ['spruce', 'bg-spruce'],
  ['spruce-hover', 'bg-spruce-hover'],
  ['spruce-tint', 'bg-spruce-tint'],
  ['amber-tint', 'bg-amber-tint'],
  ['amber-text', 'bg-amber-text'],
  ['brick', 'bg-brick'],
  ['brick-text', 'bg-brick-text'],
  ['brick-tint', 'bg-brick-tint'],
] as const;

const FAR_FUTURE = '2099-01-01T10:12:00Z';
const PAST = '2020-01-01T10:12:00Z';
const noop = () => undefined;
const styleguidePage = (page: number) => `/styleguide?page=${String(page)}`;
const EXAMPLE_TABS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'cancelled', label: 'Cancelled' },
] as const;
/** Today at a fixed time, so the "today" rail shows only `HH:MM`. */
const todayAt = (hours: number, minutes: number, seconds = 0) => {
  const date = new Date();
  date.setHours(hours, minutes, seconds, 0);
  return date.toISOString();
};

/** A 500-character explanation, the longest the platform documents. */
const LONG_EXPLANATION =
  'Fake: the card payment was declined by the issuer, so the order was cancelled. '
    .repeat(7)
    .slice(0, 500);

/** The icon and word of each notification type (specs/005-notifications R10). */
const NOTIFICATION_ICONS = [
  { word: 'Order received', Icon: ClockIcon },
  { word: 'Order confirmed', Icon: CheckIcon },
  { word: 'Order cancelled', Icon: CrossIcon },
  { word: 'Payment refunded', Icon: RefundIcon },
  { word: 'Cancellation explained', Icon: ChatIcon },
  { word: 'Update', Icon: InfoIcon },
] as const;

/** The assistant's icons (specs/006-assistant-approval), each shown next to its word. */
const ASSISTANT_ICONS = [
  { word: 'Ask assistant', Icon: SparkIcon },
  { word: 'Send', Icon: SendIcon },
  { word: 'Stop', Icon: StopIcon },
] as const;

/** Bar chart example: several values, a zero and a long label. */
const CHART_DATA = [
  { label: '28 Nov 2026', value: 5 },
  { label: '29 Nov 2026', value: 0 },
  { label: '30 Nov 2026', value: 12 },
  { label: '1 Dec 2026, a day with a long label that wraps', value: 7 },
] as const;

/** Enough columns to overflow 360px, for the table scroll example. */
const WIDE_TABLE_COLUMNS = [
  'Status',
  'Order',
  'Customer',
  'Placed',
  'Items',
  'Total',
  'Note',
] as const;

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-line pt-6">
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

function Row({ children }: { readonly children: ReactNode }) {
  return <div className="flex flex-wrap items-start gap-4">{children}</div>;
}

const approvalSummary = [
  { label: 'Order', value: '3f2a9c1e-7b4d-4e5f-8a6b-1c2d3e4f5a6b' },
  { label: 'Status', value: <StatusBadge status="PENDING" /> },
  { label: 'Total', value: '59.90' },
];

/** Fixed clock and expiry for the "under one minute" card. */
const STYLEGUIDE_NOW = Date.parse('2026-12-03T10:11:15Z');
const ONE_MINUTE_EXPIRY = '2026-12-03T10:12:00Z';

const approvalCard = {
  summary: approvalSummary,
  expiresAt: FAR_FUTURE,
  approveLabel: 'Approve cancellation',
  declineLabel: 'Keep the order',
  onApprove: noop,
  onDecline: noop,
  onExpire: noop,
};

/** Development-only catalogue of every primitive in every state (principle VI). */
export function StyleguidePage() {
  const [quantity, setQuantity] = useState(2);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [checked, setChecked] = useState(true);
  const [showDismissible, setShowDismissible] = useState(true);
  const [tab, setTab] = useState('all');

  return (
    <div className="flex flex-col gap-10">
      <PageTitle page="Styleguide" />
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-ink">Styleguide</h1>
        <p className="max-w-prose text-ink-soft">
          Every primitive in every state. Development builds only. Documented in
          docs/design-system.md.
        </p>
      </header>

      <Section title="Tokens">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {TOKENS.map(([name, swatch]) => (
            <li key={name} className="flex flex-col gap-1 text-sm">
              <span
                aria-hidden="true"
                className={`h-12 rounded-control border border-line ${swatch}`}
              />
              <span className="font-semibold">{name}</span>
            </li>
          ))}
        </ul>
        <p className="text-ink">
          Schibsted Grotesk with tabular numbers: 0123456789, 1111.11, 9999.99
        </p>
        <p className="text-sm text-ink-soft">
          Until the web font loads, text uses Schibsted Grotesk Fallback: local Arial scaled to the
          same metrics, so nothing moves when the font swaps.
        </p>
        <Row>
          <span className="rounded-image border border-ink-soft px-3 py-2">radius image (6)</span>
          <span className="rounded-control border border-ink-soft px-3 py-2">
            radius control (8)
          </span>
          <span className="rounded-panel border border-ink-soft px-3 py-2">radius panel (10)</span>
        </Row>
        <p className="max-w-conversation rounded-control border border-dashed border-ink-soft px-3 py-2 text-sm">
          max-w-conversation (780): the assistant&apos;s conversation column
        </p>
      </Section>

      <Section title="Button">
        <Row>
          <Button>Place order</Button>
          <Button variant="outline">Add to cart</Button>
          <Button variant="neutral">Keep order</Button>
          <Button variant="danger">Cancel order</Button>
          <Button disabled>Placing order…</Button>
        </Row>
      </Section>

      <Section title="Form fields">
        <div className="grid gap-6 md:grid-cols-2">
          <TextField label="Email" type="email" autoComplete="email" />
          <TextField label="Name" hint="As it should appear on your orders." />
          <TextField label="Password" type="password" error="Enter at least 10 characters" />
          <TextField label="Customer id" value="cust-fake-1" disabled readOnly />
          <SearchField label="Search products" placeholder="Search products" />
          <SearchField label="Search orders" hideLabel placeholder="Search orders" />
          <Select label="Status" defaultValue="">
            <option value="">Any status</option>
            <option value="PENDING">Pending</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="CANCELLED">Cancelled</option>
          </Select>
          <Select label="Sort by" error="Choose how to sort" defaultValue="">
            <option value="">Choose…</option>
          </Select>
          <Select label="Disabled select" disabled>
            <option>Unavailable</option>
          </Select>
          <div className="flex flex-col gap-2">
            <Checkbox
              label="Email me order updates"
              checked={checked}
              onChange={(e) => {
                setChecked(e.currentTarget.checked);
              }}
            />
            <Checkbox label="Not checked" hint="With a hint." />
            <Checkbox label="Disabled" disabled />
          </div>
          <QuantityStepper label="Quantity" value={quantity} onChange={setQuantity} max={5} />
          <QuantityStepper label="Disabled quantity" value={1} onChange={noop} disabled />
          <div className="flex flex-col gap-2">
            <QuantityStepper
              label="Described quantity"
              value={3}
              onChange={noop}
              max={3}
              describedBy="styleguide-stepper-stock"
            />
            <p id="styleguide-stepper-stock" className="self-start">
              <StockBadge state={{ kind: 'low', count: 3 }} />
            </p>
          </div>
        </div>
      </Section>

      <Section title="Status badge">
        <Row>
          <StatusBadge status="PENDING" />
          <StatusBadge status="CONFIRMED" />
          <StatusBadge status="CANCELLED" />
          <StatusBadge status="SOMETHING_NEW" />
        </Row>
      </Section>

      <Section title="Tabs">
        <Tabs
          label="Example filter"
          tabs={EXAMPLE_TABS}
          selected={tab}
          onSelect={setTab}
          panelId="styleguide-tab-panel"
        />
        <div
          role="tabpanel"
          id="styleguide-tab-panel"
          aria-labelledby={tabIdOf('styleguide-tab-panel', tab)}
          className="text-ink-soft"
        >
          Showing the {tab} panel. Arrow keys move between tabs; Home and End jump to the ends.
        </div>
      </Section>

      <Section title="Updating indicator">
        <Row>
          <UpdatingIndicator />
        </Row>
      </Section>

      <Section title="Stock badge">
        <Row>
          <StockBadge state={{ kind: 'inStock' }} />
          <StockBadge state={{ kind: 'low', count: 3 }} />
          <StockBadge state={{ kind: 'soldOut' }} />
          <StockBadge state={{ kind: 'unknown' }} />
          <StockBadge state={{ kind: 'gone' }} />
        </Row>
      </Section>

      <Section title="Pagination">
        <p className="text-ink-soft">
          One page renders nothing. Below: 3 pages on the first, 12 pages in the middle and on the
          last.
        </p>
        <Pagination page={1} pageCount={1} hrefFor={styleguidePage} label="Example, one page" />
        <Pagination page={1} pageCount={3} hrefFor={styleguidePage} label="Example, 3 pages" />
        <Pagination
          page={6}
          pageCount={12}
          hrefFor={styleguidePage}
          label="Example, 12 pages, middle"
        />
        <Pagination
          page={12}
          pageCount={12}
          hrefFor={styleguidePage}
          label="Example, 12 pages, last"
        />
      </Section>

      <Section title="Loading, empty and error states">
        <LoadingRegion label="Loading your orders" delayMs={0}>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-full max-w-prose" />
          <Skeleton className="h-4 w-2/3 max-w-prose" />
        </LoadingRegion>
        <EmptyState
          headingLevel={3}
          title="No orders yet"
          description="Orders you place show up here, with their live status."
          action={<Button variant="outline">Browse products</Button>}
        />
        <ErrorState
          headingLevel={3}
          title="We couldn't load your orders"
          description="Check your connection and try again."
          onRetry={noop}
          requestId="req-fake-0001"
        />
        <ErrorState
          headingLevel={3}
          title="This order doesn't exist"
          description="Check the link, or find the order in your order list."
        />
      </Section>

      <Section title="Toast">
        <ol className="flex max-w-96 flex-col gap-2">
          <Toast
            toast={{
              id: 1,
              tone: 'success',
              title: 'Order placed',
              description: 'Order 3f2a9c1e.',
            }}
            onDismiss={noop}
            durationMs={Number.MAX_SAFE_INTEGER}
          />
          <Toast
            toast={{ id: 2, tone: 'danger', title: "Your order wasn't placed" }}
            onDismiss={noop}
            durationMs={Number.MAX_SAFE_INTEGER}
          />
          <Toast
            toast={{ id: 3, tone: 'neutral', title: 'Cart updated' }}
            onDismiss={noop}
            durationMs={Number.MAX_SAFE_INTEGER}
          />
          <Toast
            toast={{
              id: 4,
              tone: 'success',
              title: 'Added to cart',
              description: '1 × Wireless Mouse',
              action: { label: 'Undo', onAction: noop },
            }}
            onDismiss={noop}
            durationMs={Number.MAX_SAFE_INTEGER}
          />
        </ol>
      </Section>

      <Section title="Dialog">
        <Row>
          <Button
            variant="danger"
            onClick={() => {
              setDialogOpen(true);
            }}
          >
            Cancel order
          </Button>
        </Row>
        <Dialog
          open={dialogOpen}
          onClose={() => {
            setDialogOpen(false);
          }}
          title="Cancel this order?"
          description="Order 3f2a9c1e will be cancelled and its items released. This can't be undone."
          footer={
            <>
              <Button
                variant="neutral"
                onClick={() => {
                  setDialogOpen(false);
                }}
              >
                Keep order
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setDialogOpen(false);
                }}
              >
                Cancel order
              </Button>
            </>
          }
        />
      </Section>

      <Section title="Alert">
        <div className="flex max-w-prose flex-col gap-4">
          <Alert tone="danger" title="That email and password don't match an account.">
            Check them and try again.
          </Alert>
          <Alert tone="info" title="Your session ended. Sign in to continue." />
          {showDismissible ? (
            <Alert
              tone="info"
              title="Only 3 of Wireless Mouse left, so we lowered your quantity from 5."
              onDismiss={() => {
                setShowDismissible(false);
              }}
            />
          ) : (
            <Button
              variant="outline"
              onClick={() => {
                setShowDismissible(true);
              }}
            >
              Show the dismissible alert again
            </Button>
          )}
          <Alert tone="danger" title="An account may already exist for this email.">
            <a href="/sign-in" className="font-semibold text-spruce underline">
              Sign in
            </a>{' '}
            Or use another email.
          </Alert>
        </div>
      </Section>

      <Section title="Avatar menu">
        <Row>
          <AvatarMenu
            name="Ada Lovelace"
            initials="AL"
            items={[{ label: 'Sign out', onSelect: noop }]}
          />
        </Row>
        <p className="text-ink-soft">
          Closed by default. Open it with a click, Enter, Space or Arrow Down; Escape closes it and
          returns focus to the button.
        </p>
      </Section>

      <Section title="No access state">
        <NoAccessState
          headingLevel={2}
          description="This page is for administrators. If you think you should have access, ask an administrator."
        />
        <NoAccessState
          headingLevel={2}
          title="With page actions"
          description="A whole-page no-access state passes NoAccessActions: Go to the shop, and Go back when the tab has an earlier page."
          actions={<NoAccessActions />}
        />
      </Section>

      <Section title="Offline banner">
        <OfflineBanner offline />
        <p className="text-ink-soft">
          Shown under the header while the browser is offline, in a polite status region that stays
          in the page. It cannot be dismissed; online, the region is empty and takes no height.
        </p>
      </Section>

      <Section title="Product plate">
        <Row>
          <div className="w-32">
            <ProductPlate name="Wireless Mouse" />
          </div>
          <div className="w-32">
            <ProductPlate name="Webcam HD" dimmed />
          </div>
        </Row>
        <p className="text-ink-soft">Dimmed (sold out): the neutral pair, not lowered opacity.</p>
      </Section>

      <Section title="Product grid">
        <p className="text-ink-soft">
          The grid-products layout: as many columns of at least 13.125rem as fit, one column at
          360px.
        </p>
        <ul className="grid grid-products gap-4">
          {['Wireless Mouse', 'Mechanical Keyboard', 'USB-C Hub', '27-inch Monitor'].map((name) => (
            <li key={name} className="rounded-panel border border-line bg-paper p-4">
              <ProductPlate name={name} />
              <p className="mt-3 font-semibold text-ink">{name}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Order rail">
        <div className="grid gap-8 md:grid-cols-2">
          <OrderRail
            label="Confirmed order"
            steps={[
              {
                id: 'a',
                at: '2026-11-25T10:00:00Z',
                title: 'Order placed',
                source: 'Orders',
                state: 'done',
              },
              {
                id: 'b',
                at: '2026-11-25T10:00:02Z',
                title: 'Payment processed',
                source: 'Payments',
                state: 'done',
              },
              { id: 'c', at: null, title: 'Stock reserved', source: 'Inventory', state: 'pending' },
            ]}
          />
          <OrderRail
            label="Cancelled order"
            steps={[
              {
                id: 'a',
                at: '2026-11-25T10:00:00Z',
                title: 'Order placed',
                source: 'Orders',
                state: 'done',
              },
              {
                id: 'b',
                at: '2026-11-25T10:00:02Z',
                title: 'Payment failed',
                source: 'Payments',
                state: 'failed',
              },
              {
                id: 'c',
                at: '2026-11-25T10:00:03Z',
                title: 'Order cancelled',
                source: 'Orders',
                state: 'terminal',
              },
            ]}
          />
          <OrderRail
            label="Pending order, placed today"
            steps={[
              {
                id: 'a',
                at: todayAt(10, 0),
                title: 'Order placed',
                source: 'Orders',
                state: 'done',
              },
              {
                id: 'b',
                at: null,
                title: 'Confirming payment and stock',
                source: 'We are confirming payment and stock',
                state: 'pending',
              },
            ]}
          />
          <OrderRail
            label="Confirmed order, placed today"
            steps={[
              {
                id: 'a',
                at: todayAt(9, 0),
                title: 'Order placed',
                source: 'Orders',
                state: 'done',
              },
              {
                id: 'b',
                at: todayAt(9, 0, 4),
                title: 'Confirmed',
                source: 'Orders',
                state: 'done',
              },
            ]}
          />
          <OrderRail
            label="Cancelled order with a refund, older than today"
            steps={[
              { id: 'a', at: PAST, title: 'Order placed', source: 'Orders', state: 'done' },
              {
                id: 'b',
                at: '2020-01-01T10:12:05Z',
                title: 'Cancelled',
                source: 'Orders',
                state: 'failed',
              },
              {
                id: 'c',
                at: '2020-01-01T10:12:09Z',
                title: 'Payment refunded',
                source: 'Payments',
                state: 'done',
              },
            ]}
          />
        </div>
      </Section>

      <Section title="Table scroll">
        <p className="text-ink-soft">
          A table wider than the screen scrolls inside its named, focusable region (shown here at
          360px), never the page.
        </p>
        <div className="max-w-90">
          <TableScroll label="Example wide table">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Example wide table</caption>
              <thead className="bg-bone">
                <tr>
                  {WIDE_TABLE_COLUMNS.map((column) => (
                    <th key={column} scope="col" className="px-3 py-2 whitespace-nowrap">
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[1, 2, 3].map((row) => (
                  <tr key={row} className="border-t border-line">
                    {WIDE_TABLE_COLUMNS.map((column) => (
                      <td key={column} className="px-3 py-2 whitespace-nowrap">
                        {column} {row}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      </Section>

      <Section title="Stat tile">
        <p className="text-ink-soft">
          A label and a figure inside a caller&apos;s description list, with tabular figures; a
          missing value is a dash read &quot;not available&quot;.
        </p>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Calls" value="51,234" />
          <StatTile label="Estimated cost" value="US$ 0.275142" hint="today (UTC)" />
          <StatTile label="Guardrail blocks" value={null} hint="today (UTC)" />
          <StatTile label="Calls" value="0" href="/styleguide" linkLabel="View AI usage" />
        </dl>
      </Section>

      <Section title="Bar chart">
        <p className="text-ink-soft">
          Horizontal bars sized as a share of the largest value, every label and value written as
          text. With a table holding the same numbers, the graphic is hidden from assistive
          technology; without one it is an image named by every label and value.
        </p>
        <div className="grid gap-6 lg:grid-cols-2">
          <BarChart
            title="Calls per day"
            description="Each bar is the number of assistant calls in that group. The same numbers are in the table below."
            xLabel="Calls"
            yLabel="Day"
            data={CHART_DATA}
            dataTableId="styleguide-chart-table"
          />
          <BarChart
            title="Calls per model"
            description="Each bar is the number of assistant calls in that group."
            xLabel="Calls"
            yLabel="Model"
            data={[
              { label: 'claude-sonnet-fake-with-a-very-long-model-identifier', value: 42 },
              { label: 'No model answered', value: 3 },
            ]}
          />
        </div>
        <TableScroll label="Example chart table">
          <table id="styleguide-chart-table" className="w-full text-left text-sm">
            <caption className="sr-only">Calls per day</caption>
            <thead className="bg-bone">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Day
                </th>
                <th scope="col" className="px-3 py-2 text-right">
                  Calls
                </th>
              </tr>
            </thead>
            <tbody>
              {CHART_DATA.map((datum) => (
                <tr key={datum.label} className="border-t border-line">
                  <td className="px-3 py-2">{datum.label}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{datum.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Section>

      <Section title="Assistant explanation">
        <div className="grid gap-6 lg:grid-cols-2">
          <AssistantExplanation text="Your order was cancelled because the card payment was declined. No money was taken." />
          <AssistantExplanation text={LONG_EXPLANATION}>
            <a href="/orders" className={`${buttonBase} ${BUTTON_VARIANTS.outline} self-start`}>
              View order
            </a>
          </AssistantExplanation>
        </div>
      </Section>

      <Section title="Notification type icons">
        <ul className="flex flex-wrap gap-4 text-ink">
          {NOTIFICATION_ICONS.map(({ word, Icon }) => (
            <li key={word} className="flex items-center gap-2">
              <Icon className="size-5 shrink-0" />
              {word}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Assistant icons">
        <ul className="flex flex-wrap gap-4 text-ink">
          {ASSISTANT_ICONS.map(({ word, Icon }) => (
            <li key={word} className="flex items-center gap-2">
              <Icon className="size-5 shrink-0" />
              {word}
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Approval card">
        <div className="grid gap-6 lg:grid-cols-2">
          <ApprovalCard {...approvalCard} title="Cancel order (waiting)" phase="waiting" />
          <ApprovalCard
            {...approvalCard}
            title="Cancel order (under one minute)"
            phase="waiting"
            expiresAt={ONE_MINUTE_EXPIRY}
            now={STYLEGUIDE_NOW}
          />
          <ApprovalCard {...approvalCard} title="Cancel order (sending)" phase="sending" />
          <ApprovalCard {...approvalCard} title="Cancel order (checking)" phase="checking" />
          <ApprovalCard
            {...approvalCard}
            title="Cancel order (failed)"
            phase="failed"
            error={{
              text: 'The assistant is not available right now. Orders, products and notifications still work.',
              reference: 'req-styleguide-1',
              onRetry: noop,
            }}
          />
          <ApprovalCard
            {...approvalCard}
            title="Cancel order (cancelled)"
            phase="closed"
            outcome={{ tone: 'done', text: 'Order cancelled.' }}
          />
          <ApprovalCard
            {...approvalCard}
            title="Cancel order (kept)"
            phase="closed"
            outcome={{ tone: 'neutral', text: 'Not approved. Nothing was changed.' }}
          />
          <ApprovalCard
            {...approvalCard}
            title="Cancel order (unconfirmed)"
            phase="closed"
            outcome={{
              tone: 'warning',
              text: 'We could not confirm the cancellation. Check the Orders page.',
            }}
          />
          <ApprovalCard
            {...approvalCard}
            title="Proposed action"
            description="The assistant proposed an action this page can't show."
            summary={[]}
            onApprove={undefined}
            declineLabel="Don't approve"
            phase="waiting"
          />
        </div>
      </Section>

      <Section title="App header">
        <div className="flex flex-col gap-4 rounded-panel border border-line">
          <AppHeader
            brand={BRAND}
            navLabel="Example, signed in"
            cart={{ href: '/cart', count: 1 }}
            nav={[
              { to: '/', label: 'Shop' },
              { to: '/styleguide', label: 'Styleguide' },
            ]}
            signInHref="/sign-in"
            account={{
              name: 'Ada Lovelace',
              initials: 'AL',
              onSignOut: noop,
              notificationsHref: '/notifications',
              unreadNotifications: 3,
              assistantHref: '/assistant',
            }}
          />
          <AppHeader
            brand={BRAND}
            navLabel="Example, administrator"
            cart={{ href: '/cart', count: 3 }}
            nav={[
              { to: '/', label: 'Shop' },
              { to: '/orders', label: 'Orders' },
              { to: '/admin', label: 'Admin' },
            ]}
            signInHref="/sign-in"
            account={{
              name: 'Grace Hopper',
              initials: 'GH',
              onSignOut: noop,
              notificationsHref: '/notifications',
              unreadNotifications: 0,
              assistantHref: '/assistant',
            }}
          />
          <AppHeader
            brand={BRAND}
            navLabel="Example, more than 9 new notifications"
            cart={{ href: '/cart', count: 0 }}
            nav={[{ to: '/', label: 'Shop' }]}
            signInHref="/sign-in"
            account={{
              name: 'Ada Lovelace',
              initials: 'AL',
              onSignOut: noop,
              notificationsHref: '/notifications',
              unreadNotifications: 12,
              assistantHref: '/assistant',
            }}
          />
          <AppHeader
            brand={BRAND}
            navLabel="Example, signed out, empty cart"
            cart={{ href: '/cart', count: 0 }}
            nav={[{ to: '/', label: 'Shop' }]}
            signInHref="/sign-in"
            account={null}
          />
          <AppHeader
            brand={BRAND}
            navLabel="Example, signed out, 1 item"
            cart={{ href: '/cart', count: 1 }}
            nav={[{ to: '/', label: 'Shop' }]}
            signInHref="/sign-in"
            account={null}
          />
          <AppHeader
            brand={BRAND}
            navLabel="Example, signed out, 3 items"
            cart={{ href: '/cart', count: 3 }}
            nav={[{ to: '/', label: 'Shop' }]}
            signInHref="/sign-in"
            account={null}
          />
        </div>
        <p className="text-ink-soft">
          PageShell frames this page: skip link, header and a main area at most 1240px wide with
          24px gutters.
        </p>
      </Section>
    </div>
  );
}
