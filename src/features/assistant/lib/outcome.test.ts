import { describe, expect, it } from 'vitest';
import {
  outcomeForExpiry,
  outcomeForRefusal,
  outcomeForResolved,
  outcomeForUnknownAfterReconcile,
} from './outcome';

describe('outcomeForResolved', () => {
  it.each([
    ['cancelled', 'Order cancelled.', 'done', true],
    ['rejected', 'Not approved. Nothing was changed.', 'neutral', false],
    [
      'not_cancellable',
      'This order can no longer be cancelled. Nothing was changed.',
      'neutral',
      true,
    ],
    ['failed', 'We could not confirm the cancellation. Check the Orders page.', 'warning', true],
    ['withdrawn', "We couldn't tell what happened. Check the Orders page.", 'warning', true],
    ['', "We couldn't tell what happened. Check the Orders page.", 'warning', true],
    ['__proto__', "We couldn't tell what happened. Check the Orders page.", 'warning', true],
  ])('should_map_%j', (outcome, text, tone, invalidate) => {
    expect(outcomeForResolved(outcome)).toEqual({ outcome: { tone, text }, invalidate });
  });
});

describe('outcomeForRefusal', () => {
  it('should_close_neutral_without_invalidation_when_expired_on_the_service', () => {
    expect(outcomeForRefusal({ status: 410, code: 'APPROVAL_EXPIRED' })).toEqual({
      outcome: { tone: 'neutral', text: 'Not approved. Nothing was changed.' },
      invalidate: false,
    });
  });

  it('should_close_neutral_and_invalidate_when_already_decided', () => {
    expect(outcomeForRefusal({ status: 409, code: 'APPROVAL_ALREADY_DECIDED' })).toEqual({
      outcome: { tone: 'neutral', text: 'This action was already decided.' },
      invalidate: true,
    });
  });

  it.each([
    [409, 'STREAM_ACTIVE'],
    [429, 'RATE_LIMITED'],
    [503, 'UNAVAILABLE'],
    [404, 'NOT_FOUND'],
  ])('should_return_null_for_%i_%s', (status, code) => {
    expect(outcomeForRefusal({ status, code })).toBeNull();
  });
});

describe('local outcomes', () => {
  it('should_close_neutral_on_expiry', () => {
    expect(outcomeForExpiry()).toEqual({
      outcome: { tone: 'neutral', text: 'Not approved. Nothing was changed.' },
      invalidate: false,
    });
  });

  it('should_warn_and_invalidate_when_decided_but_unconfirmed', () => {
    expect(outcomeForUnknownAfterReconcile()).toEqual({
      outcome: {
        tone: 'warning',
        text: 'This action was decided. Check the Orders page for the result.',
      },
      invalidate: true,
    });
  });
});
