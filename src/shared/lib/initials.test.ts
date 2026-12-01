import { describe, expect, it } from 'vitest';
import { initialsOf } from './initials';

describe('initialsOf', () => {
  it.each([
    ['a first and last name', 'Ada Lovelace', 'AL'],
    ['a single lower-case name', 'ada', 'A'],
    ['accented names with extra spaces', '  Émile   Zola ', 'ÉZ'],
    ['a decomposed accent', 'Émile Zola', 'ÉZ'],
    ['more than two names (first and last)', 'Ada King Lovelace', 'AL'],
    ['an emoji first letter', '😀 Smile', '😀S'],
    ['an astral letter', '𝒜da 𝒵ola', '𝒜𝒵'],
    ['a family emoji kept whole', '👨‍👩‍👧 Family', '👨‍👩‍👧F'],
    ['tabs and newlines as separators', 'grace\thopper\n', 'GH'],
  ])('should_take_the_initials_of_%s', (_label, name, expected) => {
    expect(initialsOf(name)).toBe(expected);
  });

  it.each([
    ['an empty name', ''],
    ['a blank name', '   '],
  ])('should_use_a_placeholder_for_%s', (_label, name) => {
    expect(initialsOf(name)).toBe('?');
  });
});
