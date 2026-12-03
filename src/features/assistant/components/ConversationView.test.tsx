import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoA11yViolations } from '@/shared/test/axe';
import { startAssistantTurn, startUserTurn, type Turn } from '../lib/turn';
import { ConversationView } from './ConversationView';

const TURNS: readonly Turn[] = [
  startUserTurn('user-1', 'Fake first question'),
  { ...startAssistantTurn('assistant-1', 'message'), status: 'finished', text: 'Fake answer' },
  startUserTurn('user-2', 'Fake second question'),
  startAssistantTurn('assistant-2', 'message'),
];

describe('ConversationView', () => {
  it('should_render_the_turns_in_order_without_live_semantics', async () => {
    const { container } = render(<ConversationView turns={TURNS} showTyping={false} />);
    const list = container.querySelector('ol');
    expect(list).not.toBeNull();
    expect(list).not.toHaveAttribute('role');
    expect(list).not.toHaveAttribute('aria-live');
    const items = [...(list?.children ?? [])];
    expect(items.map((li) => li.textContent)).toEqual([
      'You said: Fake first question',
      'AssistantFake answer',
      'You said: Fake second question',
      'Assistant',
    ]);
    expect(screen.queryByText('Assistant is writing…')).toBeNull();
    await expectNoA11yViolations(container);
  });

  it('should_show_the_typing_indicator_in_the_answer_being_written', async () => {
    const { container } = render(<ConversationView turns={TURNS} showTyping />);
    const items = container.querySelectorAll('ol > li');
    expect(items[3]).toHaveTextContent('Assistant is writing…');
    expect(items[1]).not.toHaveTextContent('Assistant is writing…');
    await expectNoA11yViolations(container);
  });
});
