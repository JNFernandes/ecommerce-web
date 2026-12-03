import { describe, expect, it } from 'vitest';
import { assistantKeys } from './assistantKeys';

describe('assistantKeys', () => {
  it('should_root_every_key_at_assistant', () => {
    expect(assistantKeys.all).toEqual(['assistant']);
  });

  it('should_key_a_conversation_by_its_id', () => {
    expect(assistantKeys.conversation('c-1')).toEqual(['assistant', 'conversation', 'c-1']);
  });
});
