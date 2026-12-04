import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '@/shared/lib/logger';
import { resetAssistantConversation, useAssistantStore } from '@/shared/store/assistant';
import { expectNoA11yViolations } from '@/shared/test/axe';
import {
  approvalId,
  ASSISTANT_REQUEST_ID,
  approvalRequired,
  assistantOrderId,
  assistantUrls,
  chatStore,
  conversationId,
  decisionStream,
  failedAnswer,
  frames,
  groundedAnswer,
  liveStream,
  refusal,
  replacedAnswer,
  type ChatStore,
  type Reply,
} from '@/shared/test/handlers/assistant';
import { createTestQueryClient } from '@/shared/test/render';
import { server } from '@/shared/test/server';
import { resetSession, startTestSession } from '@/shared/test/session';
import { AssistantPage } from './AssistantPage';

let store: ChatStore;

beforeEach(() => {
  startTestSession();
  store = chatStore();
  server.use(...store.handlers);
});

afterEach(() => {
  vi.useRealTimers();
  resetSession();
  resetAssistantConversation();
});

function renderPage(client = createTestQueryClient()) {
  const router = createMemoryRouter(
    [
      { path: '/assistant', element: <AssistantPage /> },
      { path: '*', element: <p>Elsewhere</p> },
    ],
    { initialEntries: ['/assistant'] },
  );
  const view = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router, client };
}

const composer = () => screen.getByRole('textbox', { name: 'Message the assistant' });
/** A finished answer is also announced in the status region; match only the visible one. */
const VISIBLE_ONLY = { ignore: '[data-live], script, style' } as const;
const statusRegion = () => {
  const region = document.querySelector('[data-live="assistant"]');
  if (!region) throw new Error('no status region');
  return region;
};
const conversation = () => {
  const list = document.querySelector('ol');
  if (!list) throw new Error('no conversation list');
  return list;
};

async function ask(text: string) {
  await userEvent.type(composer(), `${text}{Enter}`);
}

describe('AssistantPage (US1)', () => {
  it('should_open_with_an_empty_conversation_starters_and_capabilities', async () => {
    const { container } = renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Order assistant' })).toBeVisible();
    expect(screen.getByText('Ask about your orders, products or notifications.')).toBeVisible();
    expect(screen.getAllByRole('button', { name: /order|stock/ })).toHaveLength(3);
    expect(screen.getByRole('complementary', { name: 'What it can do' })).toBeVisible();
    expect(composer()).toBeVisible();
    expect(store.requests).toHaveLength(0);
    await expectNoA11yViolations(container);
  });

  it('should_send_a_starter_and_show_it_in_the_user_bubble', async () => {
    renderPage();
    await userEvent.click(
      screen.getByRole('button', { name: 'What is the status of my last order?' }),
    );
    expect(
      await within(conversation()).findByText('What is the status of my last order?'),
    ).toBeVisible();
    await waitFor(() => {
      expect(store.requestsTo('/messages')).toHaveLength(1);
    });
    expect(store.requestsTo('/messages')[0]?.body).toEqual({
      content: 'What is the status of my last order?',
    });
    expect(screen.queryByRole('button', { name: 'Which products are in stock?' })).toBeNull();
  });

  it('should_show_a_plain_chip_and_stream_the_answer_under_the_assistant_label', async () => {
    const stream = liveStream();
    stream.push(frames.messageStart(), frames.toolCall('list_my_orders'));
    store.nextReply(stream);
    const { container } = renderPage();
    await ask('Where is my order?');
    const chips = await screen.findByRole('list', { name: 'What the assistant did' });
    expect(chips).toHaveTextContent('Looked up your orders');
    expect(container).not.toHaveTextContent('list_my_orders');
    stream.push(frames.token('Your order '));
    expect(await screen.findByText('Your order')).toBeVisible();
    const answer = chips.closest('li');
    expect(answer).toHaveAttribute('aria-busy', 'true');
    expect(within(answer as HTMLElement).getByText('Assistant')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeVisible();
    await expectNoA11yViolations(container);
    stream.push(frames.token('is PENDING.'), frames.messageEnd());
    stream.close();
    await waitFor(() => {
      expect(answer).toHaveAttribute('aria-busy', 'false');
    });
    expect(answer).toHaveTextContent('Your order is PENDING.');
  });

  it('should_announce_the_finished_answer_once_not_each_fragment', async () => {
    const stream = liveStream();
    stream.push(frames.messageStart());
    store.nextReply(stream);
    renderPage();
    await ask('Where is my order?');
    stream.push(frames.token('Fragment one '));
    expect(await screen.findByText('Fragment one')).toBeVisible();
    expect(statusRegion()).toHaveTextContent('');
    stream.push(frames.token('and two.'));
    expect(await screen.findByText('Fragment one and two.')).toBeVisible();
    expect(statusRegion()).toHaveTextContent('');
    stream.push(frames.messageEnd());
    stream.close();
    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent('Fragment one and two.');
    });
  });

  it('should_return_focus_to_the_composer_after_the_reply', async () => {
    store.nextReply(groundedAnswer('Fake: it is pending.'));
    renderPage();
    await ask('Where is my order?');
    expect(await screen.findByText('Fake: it is pending.')).toBeVisible();
    await waitFor(() => {
      expect(composer()).toHaveFocus();
    });
    expect(composer()).toHaveValue('');
  });

  it('should_stop_the_answer_and_mark_it_stopped', async () => {
    const stream = liveStream();
    stream.push(frames.messageStart(), frames.token('Partial fake answer'));
    store.nextReply(stream);
    renderPage();
    await ask('Where is my order?');
    expect(await screen.findByText('Partial fake answer')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(await screen.findByText('Stopped')).toBeVisible();
    expect(screen.getByText('Partial fake answer')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Send' })).toBeVisible();
    await waitFor(() => {
      expect(stream.aborted()).toBe(true);
    });
    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent('Answer stopped.');
    });
  });

  it('should_render_formatting_from_the_allowlist_only', async () => {
    store.nextReply(
      groundedAnswer('Fake **bold** and [link](https://example.test) <img src=x onerror=alert(1)>'),
    );
    const { container } = renderPage();
    await ask('Format please');
    expect(await screen.findByText('bold')).toBeVisible();
    expect(container.querySelector('strong')).toHaveTextContent('bold');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('link', { name: /link/ })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    expect(container).toHaveTextContent('<img src=x onerror=alert(1)>');
  });
});

/** An expiry `minutes` from now, so the card waits. */
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

const cardRegion = () => screen.getByRole('region', { name: 'Cancel order' });
const approveButton = () => screen.getByRole('button', { name: 'Approve cancellation' });
const keepButton = () => screen.getByRole('button', { name: 'Keep the order' });

async function askForCard(expiresAt = inMinutes(9)) {
  store.nextReply(approvalRequired({ expiresAt, totalAmount: 59.9 }));
  const view = renderPage();
  await ask('Cancel my pending order');
  expect(await screen.findByRole('region', { name: 'Cancel order' })).toBeVisible();
  await waitFor(() => {
    expect(composer()).toHaveFocus();
  });
  return view;
}

describe('AssistantPage (US2)', () => {
  it('should_show_the_card_with_order_status_total_and_time_left', async () => {
    const { container } = await askForCard();
    const card = cardRegion();
    expect(card).toHaveTextContent(assistantOrderId(1));
    expect(card).toHaveTextContent('StatusPending');
    expect(card).toHaveTextContent(/Total59[.,]90/);
    expect(within(card).getByText(/^Time left \d:\d\d$/)).toHaveAttribute('aria-hidden', 'true');
    expect(within(card).getByText(/^Expires at/)).toHaveClass('sr-only');
    expect(screen.getByRole('list', { name: 'What the assistant did' })).toHaveTextContent(
      'Prepared a cancellation for your approval',
    );
    expect(store.requestsTo('/approvals/', 'POST')).toHaveLength(0);
    await expectNoA11yViolations(container);
  });

  it('should_point_to_the_card_when_yes_is_typed', async () => {
    await askForCard();
    const before = store.requests.length;
    await ask('yes');
    expect(
      await screen.findByText('Use the buttons on the card to approve or keep the order.'),
    ).toBeVisible();
    expect(composer()).toHaveValue('yes');
    expect(store.requests).toHaveLength(before);
  });

  it('should_keep_the_order_and_show_a_neutral_outcome_with_the_keyboard_only', async () => {
    const { container } = await askForCard();
    await userEvent.tab({ shift: true });
    expect(keepButton()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const outcome = await screen.findByText('Not approved. Nothing was changed.');
    expect(outcome).toHaveClass('bg-bone');
    await waitFor(() => {
      expect(outcome).toHaveFocus();
    });
    expect(store.requestsTo(`/approvals/${approvalId(1)}`)[0]?.body).toEqual({
      decision: 'reject',
    });
    expect(await screen.findByText('Fake follow-up answer.', VISIBLE_ONLY)).toBeVisible();
    expect(outcome).toHaveFocus();
    await expectNoA11yViolations(container);
  });

  it('should_cancel_the_order_after_approval_and_focus_the_outcome_with_the_keyboard_only', async () => {
    const { container } = await askForCard();
    await userEvent.tab({ shift: true });
    await userEvent.tab({ shift: true });
    expect(approveButton()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const outcome = await screen.findByText('Order cancelled.');
    expect(outcome).toHaveClass('bg-spruce-tint');
    await waitFor(() => {
      expect(outcome).toHaveFocus();
    });
    expect(approveButton()).toBeDisabled();
    expect(keepButton()).toBeDisabled();
    expect(store.requestsTo(`/approvals/${approvalId(1)}`)).toHaveLength(1);
    await expectNoA11yViolations(container);
  });

  it('should_show_a_warning_outcome_when_the_cancellation_is_unconfirmed', async () => {
    const { container } = await askForCard();
    store.nextDecision(decisionStream('failed'));
    await userEvent.click(approveButton());
    expect(
      await screen.findByText('We could not confirm the cancellation. Check the Orders page.'),
    ).toHaveClass('bg-amber-tint');
    await expectNoA11yViolations(container);
  });

  it('should_disable_the_buttons_when_the_countdown_reaches_zero', async () => {
    // Only the clock is fake: the card's one-second tick stays real (so do jsdom's frames).
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.parse('2026-12-03T10:00:00.000Z'));
    await askForCard('2026-12-03T10:01:00.000Z');
    expect(within(cardRegion()).getByText('Time left 1:00')).toBeInTheDocument();
    vi.setSystemTime(Date.parse('2026-12-03T10:01:00.000Z'));
    await waitFor(
      () => {
        expect(approveButton()).toBeDisabled();
      },
      { timeout: 3000 },
    );
    expect(keepButton()).toBeDisabled();
    expect(await screen.findByText('Not approved. Nothing was changed.')).toBeVisible();
    expect(store.requestsTo('/approvals/', 'POST')).toHaveLength(0);
    expect(composer()).toHaveFocus();
  });

  it('should_show_retry_without_an_outcome_when_the_decision_fails', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const { container } = await askForCard();
    store.nextDecision(refusal(503, 'UNAVAILABLE'));
    await userEvent.click(approveButton());
    const alert = await within(cardRegion()).findByRole('alert');
    expect(alert).toHaveTextContent('The assistant is not available right now.');
    expect(alert).toHaveTextContent('Reference req-fake-assistant-1');
    expect(screen.queryByText('Order cancelled.')).toBeNull();
    expect(alert).not.toHaveTextContent('UNAVAILABLE');
    await expectNoA11yViolations(container);
    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Order cancelled.')).toBeVisible();
    expect(store.requestsTo(`/approvals/${approvalId(1)}`)).toHaveLength(2);
  });
});

describe('AssistantPage (US3)', () => {
  const CODES =
    /RATE_LIMITED|BUDGET_EXCEEDED|LLM_UNAVAILABLE|INTERNAL|STREAM_ACTIVE|CONVERSATION_FULL|UNAVAILABLE|Fake service message|Fake refusal message/;

  it.each<[string, () => Reply, string]>([
    ['rate limit', () => refusal(429, 'RATE_LIMITED', 45), 'You can try again in 45 seconds.'],
    [
      'usage limit',
      () => failedAnswer('BUDGET_EXCEEDED', 'user'),
      'The assistant has reached its usage limit for now.',
    ],
    [
      'unavailable',
      () => failedAnswer('LLM_UNAVAILABLE'),
      'The assistant is not available right now.',
    ],
    [
      'unavailable before the stream',
      () => refusal(503, 'UNAVAILABLE'),
      'The assistant is not available right now.',
    ],
    ['busy', () => refusal(409, 'STREAM_ACTIVE'), 'An answer is already in progress.'],
    ['full', () => refusal(409, 'CONVERSATION_FULL'), 'This conversation is full.'],
    ['invalid message', () => refusal(422, 'VALIDATION_FAILED'), "That message couldn't be sent."],
  ])('should_show_plain_messages_and_no_codes_for_each_failure_%s', async (_name, reply, text) => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    store.nextReply(reply());
    const { container } = renderPage();
    await ask('Where is my order?');
    expect(await screen.findByText(text, { exact: false })).toBeVisible();
    expect(document.body.textContent).not.toMatch(CODES);
    await expectNoA11yViolations(container);
  });

  it('should_keep_the_text_above_a_refusal_and_show_the_reference', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    store.nextReply(refusal(409, 'STREAM_ACTIVE'));
    renderPage();
    await ask('Where is my order?');
    expect(await screen.findByText('Reference')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Copy reference' })).toBeVisible();
    expect(composer()).toHaveValue('Where is my order?');
  });

  it('should_start_a_new_conversation_from_a_full_one', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    store.nextReply(refusal(409, 'CONVERSATION_FULL'));
    renderPage();
    await ask('Where is my order?');
    await userEvent.click(await screen.findByRole('button', { name: 'Start a new conversation' }));
    expect(useAssistantStore.getState().conversationId).toBeNull();
    expect(screen.getByText('Ask about your orders, products or notifications.')).toBeVisible();
  });
});

describe('AssistantPage (US4)', () => {
  const ORIGINAL = 'Fake original text that broke a rule.';

  it('should_remove_the_original_text_from_the_page_and_the_accessibility_tree', async () => {
    const stream = liveStream();
    stream.push(frames.messageStart(), frames.token(ORIGINAL));
    store.nextReply(stream);
    const { container } = renderPage();
    await ask('Tell me something');
    expect(await screen.findByText(ORIGINAL)).toBeInTheDocument();
    stream.push(frames.messageReplaced('Fake replacement text.'), frames.messageEnd('replaced'));
    stream.close();
    expect(await screen.findByText('Fake replacement text.')).toBeVisible();
    expect(
      screen.getByText('This answer was replaced because it could not be verified.'),
    ).toBeVisible();
    expect(document.body.textContent).not.toContain(ORIGINAL);
    const named = [...document.querySelectorAll('[aria-label], [title]')].map(
      (node) => `${node.getAttribute('aria-label') ?? ''}${node.getAttribute('title') ?? ''}`,
    );
    expect(named.join(' ')).not.toContain(ORIGINAL);
    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent(
        'Fake replacement text. This answer was replaced because it could not be verified.',
      );
    });
    expect(statusRegion().textContent).not.toContain(ORIGINAL);
    await expectNoA11yViolations(container);
  });

  it('should_show_a_refusal_as_a_normal_answer', async () => {
    store.nextReply([
      frames.messageStart(),
      frames.token("Fake: I can't help with that."),
      frames.messageEnd('blocked'),
    ]);
    renderPage();
    await ask('Something off-topic');
    expect(await screen.findByText("Fake: I can't help with that.")).toBeVisible();
    expect(screen.queryByText('Incomplete')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('should_never_show_the_original_of_a_replaced_answer_sent_whole', async () => {
    store.nextReply(replacedAnswer(ORIGINAL, 'Fake replacement text.'));
    renderPage();
    await ask('Tell me something');
    expect(await screen.findByText('Fake replacement text.')).toBeVisible();
    expect(document.body.textContent).not.toContain(ORIGINAL);
  });
});

describe('AssistantPage (US5)', () => {
  it('should_ask_before_starting_a_new_conversation_while_streaming', async () => {
    const stream = liveStream();
    stream.push(frames.messageStart(), frames.token('Partial'));
    store.nextReply(stream);
    renderPage();
    await ask('Where is my order?');
    expect(await screen.findByText('Partial')).toBeVisible();
    const trigger = screen.getByRole('button', { name: 'New conversation' });
    await userEvent.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Start a new conversation?' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Keep this conversation' }));
    expect(screen.getByText('Partial')).toBeVisible();
    expect(stream.aborted()).toBe(false);
    expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('button', { name: 'Start new conversation' }));
    await waitFor(() => {
      expect(stream.aborted()).toBe(true);
    });
    expect(screen.queryByText('Partial')).toBeNull();
    expect(useAssistantStore.getState().conversationId).toBeNull();
  });

  it('should_start_a_new_conversation_without_asking_when_idle', async () => {
    renderPage();
    await ask('Where is my order?');
    expect(
      await screen.findByText('Fake answer: your last order is SHIPPED.', VISIBLE_ONLY),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'New conversation' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('Ask about your orders, products or notifications.')).toBeVisible();
    expect(composer()).toHaveFocus();
  });

  it('should_show_the_loading_skeleton_only_after_300_ms', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    useAssistantStore.getState().openConversation(store.addConversation().id);
    server.use(http.get(assistantUrls.conversation, () => new Promise<Response>(() => undefined)));
    const { container } = renderPage();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(screen.queryByText('Loading the conversation')).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByText('Loading the conversation')).toBeInTheDocument();
    expect(composer).toThrow();
    vi.useRealTimers();
    await expectNoA11yViolations(container);
  });

  it('should_offer_a_new_conversation_when_not_found', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    useAssistantStore.getState().openConversation(conversationId(99));
    const { container } = renderPage();
    expect(await screen.findByRole('heading', { name: 'Conversation not found' })).toBeVisible();
    expect(
      screen.getByText('It may have been removed. Start a new one to keep asking.'),
    ).toBeVisible();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole('button', { name: 'Start a new conversation' }));
    expect(useAssistantStore.getState().conversationId).toBeNull();
    expect(screen.getByText('Ask about your orders, products or notifications.')).toBeVisible();
  });

  it('should_show_the_read_error_with_try_again', async () => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const stored = store.addConversation();
    useAssistantStore.getState().openConversation(stored.id);
    store.nextRead(refusal(403, 'FORBIDDEN'));
    const { container } = renderPage();
    expect(
      await screen.findByRole('heading', { name: "We couldn't load this conversation" }),
    ).toBeVisible();
    expect(screen.getByText(ASSISTANT_REQUEST_ID)).toBeVisible();
    await expectNoA11yViolations(container);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByText('Ask about your orders, products or notifications.'),
    ).toBeVisible();
  });

  it('should_write_no_message_text_to_browser_storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const openDb = 'indexedDB' in window ? vi.spyOn(window.indexedDB, 'open') : null;
    store.nextReply(approvalRequired({ expiresAt: inMinutes(9) }));
    renderPage();
    await ask('Fake private question about my order');
    await userEvent.click(await screen.findByRole('button', { name: 'Keep the order' }));
    expect(await screen.findByText('Not approved. Nothing was changed.')).toBeVisible();
    expect(setItem).not.toHaveBeenCalled();
    expect(openDb?.mock.calls ?? []).toEqual([]);
    expect(window.localStorage).toHaveLength(0);
    expect(window.sessionStorage).toHaveLength(0);
  });
});
