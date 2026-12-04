/**
 * Every string of the demo guide, verbatim from specs/008-polish-demo-readiness contracts/ui.md
 * § Demo guide and research R11. `docs/demo.md` repeats the same steps; keep the two in step.
 *
 * Steps 6 and 7 repeat two assistant starters word for word. Features never import each other,
 * so the words are copied, and the assistant's `Starters` test and this feature's test both pin
 * them (research R9). No password and no token belongs in this file.
 */

export interface DemoLink {
  /** An in-app path of the route table. */
  readonly to: string;
  /** Read after "Open": "Open the shop". */
  readonly label: string;
}

export interface DemoStepCopy {
  /** 1–8, the fixed order of the walkthrough. */
  readonly order: number;
  readonly title: string;
  readonly instruction: string;
  readonly lookFor: string;
  readonly link: DemoLink;
  /** Prompts to paste into the assistant (steps 6 and 7 only). */
  readonly prompts?: readonly string[] | undefined;
}

export interface DemoAccount {
  /** A display word, not the Identity role enum. */
  readonly role: 'Customer' | 'Administrator';
  readonly email: string;
  /** Where the password is written down. Never the password itself. */
  readonly passwordWhere: string;
}

export const PAGE_TITLE = 'Demo guide';
export const INTRO =
  'Follow these eight steps to see the whole app in about five minutes. Start the platform first (see the README).';
export const ACCOUNTS_HEADING = 'Example accounts';
export const STEPS_LABEL = 'Steps';
export const PASSWORDS_NOTE =
  'Passwords are in the ecommerce-infra README. Sign-in is never filled in for you.';
/** Shown after the customer's email. */
export const CUSTOMER_NOTE = '(register it in step 1 if it does not exist)';
export const LOOK_FOR = 'What to look for:';
export const openLabel = (label: string): string => `Open ${label}`;

// Copy feedback (research R10)
export const COPY_PROMPT = 'Copy prompt';
export const COPIED = 'Copied';
export const COPIED_STATUS = 'Prompt copied.';
export const COPY_FAILED = "Couldn't copy. Select the prompt and copy it by hand.";

const INFRA_README = 'ecommerce-infra README';

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  { role: 'Customer', email: 'alice@example.com', passwordWhere: INFRA_README },
  { role: 'Administrator', email: 'admin@example.com', passwordWhere: INFRA_README },
];

const THE_SHOP: DemoLink = { to: '/', label: 'the shop' };
const THE_ASSISTANT: DemoLink = { to: '/assistant', label: 'the assistant' };

export const DEMO_STEPS: readonly DemoStepCopy[] = [
  {
    order: 1,
    title: 'Sign in',
    instruction:
      'Sign in as the customer. If the account does not exist yet, choose Create an account and register it first.',
    lookFor:
      'The header shows your initials and the Orders link. Reloading the page signs you out: the session lives in memory only.',
    link: { to: '/sign-in', label: 'sign-in' },
  },
  {
    order: 2,
    title: 'Browse the shop',
    instruction: 'Search for a product, filter the list and open a product page.',
    lookFor:
      'Search and filters stay in the address, and the stock badges use colour, an icon and a word.',
    link: THE_SHOP,
  },
  {
    order: 3,
    title: 'Add a product to your cart',
    instruction: 'Add a product that is in stock, from the shop or from its product page.',
    lookFor: 'The cart count in the header goes up, and Undo is offered for 5 seconds.',
    link: THE_SHOP,
  },
  {
    order: 4,
    title: 'Place the order',
    instruction: 'Open your cart, check the order summary and press Place order.',
    lookFor:
      'Place order is disabled while it is sent. You land on Order placed with the status Pending.',
    link: { to: '/cart', label: 'your cart' },
  },
  {
    order: 5,
    title: 'Watch the order confirm',
    instruction: 'Open your orders and keep the new order in view.',
    lookFor: 'Pending changes to Confirmed by itself within seconds, and the change is announced.',
    link: { to: '/orders', label: 'your orders' },
  },
  {
    order: 6,
    title: 'Ask the assistant a question',
    instruction: 'Open the assistant and send this question, or pick it from the starters.',
    lookFor:
      "The answer streams in, labelled as the assistant's, with chips that say what it looked up.",
    link: THE_ASSISTANT,
    prompts: ['What is the status of my last order?'],
  },
  {
    order: 7,
    title: 'Request a cancellation and approve it',
    instruction:
      'Place a new order, then ask the assistant to cancel it right away. Read the approval card before you decide.',
    lookFor:
      'Nothing happens until you press Approve cancellation on the card. Typing "yes" does not approve. Place a new order first if none is pending.',
    link: THE_ASSISTANT,
    prompts: ['Cancel my pending order'],
  },
  {
    order: 8,
    title: 'Open the AI usage as an administrator',
    instruction: 'Sign out, sign in as the administrator and open AI usage.',
    lookFor:
      'Sign out, sign in as the administrator, and see calls, tokens and the estimated cost for the last 7 days.',
    link: { to: '/admin/ai-usage', label: 'AI usage' },
  },
];
