/**
 * Every user-facing string of the assistant page, verbatim from
 * specs/006-assistant-approval contracts/ui.md and research R9, R11 and R13. No error code and no
 * service `message` is ever shown: failures and outcomes map to these words.
 */

// Page and layout
export const PAGE_TITLE = 'Order assistant';
export const NEW_CONVERSATION = 'New conversation';
export const EMPTY_INTRO = 'Ask about your orders, products or notifications.';
export const STARTERS = [
  'What is the status of my last order?',
  'Which products are in stock?',
  'Cancel my pending order',
] as const;
export const CAPABILITIES_TITLE = 'What it can do';
export const CAPABILITIES = [
  'Read your orders',
  'Check products and stock',
  'Explain your notifications',
  'Cancel a pending order, only after you approve',
] as const;

// Messages
/** Visually hidden heading of the conversation column (keeps heading levels in order). */
export const CONVERSATION_HEADING = 'Conversation';
export const ASSISTANT_LABEL = 'Assistant';
export const YOU_SAID = 'You said:';
export const CHIPS_LABEL = 'What the assistant did';
export const TYPING = 'Assistant is writing…';
export const STOPPED_MARKER = 'Stopped';
export const INCOMPLETE_MARKER = 'Incomplete';
export const REPLACEMENT_NOTE = 'This answer was replaced because it could not be verified.';
export const OPENS_IN_NEW_TAB = '(opens in a new tab)';

// Announcements (the page's polite status region)
export const ANSWER_STOPPED = 'Answer stopped.';
export const CONNECTION_LOST = 'Connection lost.';

// Composer
export const COMPOSER_LABEL = 'Message the assistant';
export const COMPOSER_MAX_LENGTH = 2000;
export const SEND = 'Send';
export const STOP = 'Stop';
export const COMPOSER_NOTE =
  'The assistant can make mistakes. Check order details on the Orders page before you rely on them.';
export const APPROVAL_PENDING_NOTE = 'Use the buttons on the card to approve or keep the order.';

/** The counter shown in danger once the message is over the limit. */
export function composerCounter(length: number): string {
  return `${String(length)} / ${String(COMPOSER_MAX_LENGTH)} characters. Shorten your message to send it.`;
}

// Tool chips (R13)
export const CHIP_ORDERS = 'Looked up your orders';
export const CHIP_PRODUCTS = 'Checked product stock';
export const CHIP_NOTIFICATIONS = 'Read your notifications';
export const CHIP_CANCELLATION = 'Prepared a cancellation for your approval';
export const CHIP_OTHER = 'Looked something up';

// Approval card (R8)
export const CARD_TITLE = 'Cancel order';
export const CARD_APPROVE = 'Approve cancellation';
export const CARD_DECLINE = 'Keep the order';
export const CARD_ORDER = 'Order';
export const CARD_STATUS = 'Status';
export const CARD_TOTAL = 'Total';
export const CARD_TOTAL_UNKNOWN = 'Total unknown';
export const CARD_UNKNOWN_TITLE = 'Proposed action';
export const CARD_UNKNOWN_BODY = "The assistant proposed an action this page can't show.";
export const CARD_UNKNOWN_DECLINE = "Don't approve";
export const CARD_CHECKING = 'Checking what happened…';
export const CARD_ONE_MINUTE_LEFT = 'One minute left to decide.';
export const CARD_RETRY = 'Retry';
export const DECISION_NOT_SENT = "We couldn't send your decision. Try again.";

/** The visible countdown ("Time left 9:41"). */
export function timeLeft(countdown: string): string {
  return `Time left ${countdown}`;
}

/** The stable expiry for assistive technology ("Expires at 10:12"). */
export function expiresAt(time: string): string {
  return `Expires at ${time}`;
}

// Outcomes (R9)
export const OUTCOME_CANCELLED = 'Order cancelled.';
export const OUTCOME_NOT_APPROVED = 'Not approved. Nothing was changed.';
export const OUTCOME_NOT_CANCELLABLE =
  'This order can no longer be cancelled. Nothing was changed.';
export const OUTCOME_FAILED = 'We could not confirm the cancellation. Check the Orders page.';
export const OUTCOME_UNKNOWN = "We couldn't tell what happened. Check the Orders page.";
export const OUTCOME_ALREADY_DECIDED = 'This action was already decided.';
export const OUTCOME_DECIDED_UNCONFIRMED =
  'This action was decided. Check the Orders page for the result.';

// Failures (R11)
export const FAILURE_USAGE_LIMIT =
  'The assistant has reached its usage limit for now. Please try again later. Orders, products and notifications still work.';
export const FAILURE_UNAVAILABLE =
  'The assistant is not available right now. Orders, products and notifications still work.';
export const FAILURE_CONNECTION_LOST = 'Connection lost.';
export const FAILURE_BUSY = 'An answer is already in progress. Please wait for it to finish.';
export const FAILURE_FULL = 'This conversation is full.';
export const FAILURE_INVALID_MESSAGE = "That message couldn't be sent. Try a shorter message.";
export const TRY_AGAIN = 'Try again';
export const START_NEW_CONVERSATION = 'Start a new conversation';
export const COPY_REFERENCE = 'Copy reference';

/** The rate-limit message; `when` is "in 45 seconds" or "in a little while". */
export function failureRateLimited(when: string): string {
  return `You've sent a lot of messages. You can try again ${when}.`;
}

/** The reference line of a failure ("Reference req-…"). */
export function reference(id: string): string {
  return `Reference ${id}`;
}

// Not found and read error (R12)
export const NOT_FOUND_TITLE = 'Conversation not found';
export const NOT_FOUND_BODY = 'It may have been removed. Start a new one to keep asking.';
export const READ_ERROR = "We couldn't load this conversation.";
export const READ_ERROR_BODY = 'Check your connection and try again.';
export const LOADING_CONVERSATION = 'Loading the conversation';

// New conversation dialog
export const DIALOG_TITLE = 'Start a new conversation?';
export const DIALOG_BODY = 'The answer being written will stop.';
export const DIALOG_CONFIRM = 'Start new conversation';
export const DIALOG_CANCEL = 'Keep this conversation';
