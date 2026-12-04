import { describe, expect, it } from 'vitest';
import { DEMO_ACCOUNTS, DEMO_STEPS } from './copy';
import copySource from './copy.ts?raw';

describe('demo guide copy', () => {
  it('should_list_the_eight_steps_in_order_with_their_titles_and_links', () => {
    expect(
      DEMO_STEPS.map((step) => [step.order, step.title, step.link.to, step.link.label]),
    ).toEqual([
      [1, 'Sign in', '/sign-in', 'sign-in'],
      [2, 'Browse the shop', '/', 'the shop'],
      [3, 'Add a product to your cart', '/', 'the shop'],
      [4, 'Place the order', '/cart', 'your cart'],
      [5, 'Watch the order confirm', '/orders', 'your orders'],
      [6, 'Ask the assistant a question', '/assistant', 'the assistant'],
      [7, 'Request a cancellation and approve it', '/assistant', 'the assistant'],
      [8, 'Open the AI usage as an administrator', '/admin/ai-usage', 'AI usage'],
    ]);
  });

  it('should_give_every_step_an_instruction_and_what_to_look_for', () => {
    for (const step of DEMO_STEPS) {
      expect(step.instruction).not.toBe('');
      expect(step.lookFor).not.toBe('');
    }
  });

  // The two prompts repeat the assistant's starters word for word (research R9); the assistant's
  // Starters test pins the same literals.
  it('should_offer_prompts_only_in_steps_6_and_7_with_the_exact_starter_words', () => {
    expect(DEMO_STEPS.map((step) => step.prompts ?? [])).toEqual([
      [],
      [],
      [],
      [],
      [],
      ['What is the status of my last order?'],
      ['Cancel my pending order'],
      [],
    ]);
  });

  it('should_name_the_example_accounts_by_email_and_point_to_the_passwords', () => {
    expect(DEMO_ACCOUNTS).toEqual([
      { role: 'Customer', email: 'alice@example.com', passwordWhere: 'ecommerce-infra README' },
      {
        role: 'Administrator',
        email: 'admin@example.com',
        passwordWhere: 'ecommerce-infra README',
      },
    ]);
  });

  it('should_never_contain_a_password_or_a_token', () => {
    expect(copySource).not.toMatch(/password\s*[:=]|Passw0rd|a-long-password|fake password/i);
    expect(copySource).not.toMatch(/eyJ[\w-]{10,}|bearer\s+\w|[A-Za-z0-9+/_-]{32,}/i);
  });
});
