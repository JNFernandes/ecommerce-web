const PLACEHOLDER = '?';

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** The first user-perceived character (grapheme), so accents and emoji are never split. */
function firstGrapheme(word: string): string {
  const [first] = graphemes.segment(word);
  return first?.segment ?? '';
}

/**
 * Initials for the avatar: the first character of the first and last words, upper-cased
 * (`"Ada Lovelace"` → `"AL"`, `"ada"` → `"A"`), or `"?"` for a blank name. Display only.
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  const first = words.at(0);
  if (first === undefined) return PLACEHOLDER;
  const last = words.length > 1 ? words.at(-1) : undefined;
  return [first, last]
    .filter((word): word is string => word !== undefined)
    .map((word) => firstGrapheme(word).toUpperCase())
    .join('');
}
