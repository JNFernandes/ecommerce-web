import { describe, expect, it } from 'vitest';
import { parseAssistantMarkdown, type Block, type Inline } from './markdown';

const text = (value: string): Inline => ({ type: 'text', text: value });
const paragraph = (...lines: Inline[][]): Block => ({ type: 'paragraph', lines });

/** The text of `blocks` with every node flattened, as a reader would see it. */
function plain(blocks: readonly Block[]): string {
  const inline = (nodes: readonly Inline[]): string =>
    nodes
      .map((node) =>
        node.type === 'text' || node.type === 'code' ? node.text : inline(node.children),
      )
      .join('');
  return blocks
    .map((block) =>
      block.type === 'paragraph'
        ? block.lines.map(inline).join('\n')
        : block.items.map(inline).join('\n'),
    )
    .join('\n\n');
}

/** True when any node of `blocks` has `type`. */
function has(blocks: readonly Block[], type: Inline['type']): boolean {
  const search = (nodes: readonly Inline[]): boolean =>
    nodes.some(
      (node) =>
        node.type === type ||
        (node.type !== 'text' && node.type !== 'code' && search(node.children)),
    );
  return blocks.some((block) =>
    (block.type === 'paragraph' ? block.lines : block.items).some(search),
  );
}

describe('parseAssistantMarkdown', () => {
  it('should_split_paragraphs_on_blank_lines_and_keep_line_breaks', () => {
    expect(parseAssistantMarkdown('First line\nsecond line\n\nNext paragraph')).toEqual([
      paragraph([text('First line')], [text('second line')]),
      paragraph([text('Next paragraph')]),
    ]);
  });

  it('should_return_nothing_for_empty_text', () => {
    expect(parseAssistantMarkdown('')).toEqual([]);
    expect(parseAssistantMarkdown('\n\n  \n')).toEqual([]);
  });

  it('should_parse_strong_em_and_code', () => {
    expect(parseAssistantMarkdown('**Shipped** on *Monday* or _Tuesday_ with `ORD-1`')).toEqual([
      paragraph([
        { type: 'strong', children: [text('Shipped')] },
        text(' on '),
        { type: 'em', children: [text('Monday')] },
        text(' or '),
        { type: 'em', children: [text('Tuesday')] },
        text(' with '),
        { type: 'code', text: 'ORD-1' },
      ]),
    ]);
  });

  it('should_keep_underscores_inside_words_literal', () => {
    expect(parseAssistantMarkdown('call list_my_orders now')).toEqual([
      paragraph([text('call list_my_orders now')]),
    ]);
  });

  it('should_parse_one_level_of_bullet_and_numbered_lists', () => {
    expect(parseAssistantMarkdown('Your orders:\n- one\n* **two**\n\n1. first\n2. second')).toEqual(
      [
        paragraph([text('Your orders:')]),
        {
          type: 'list',
          ordered: false,
          items: [[text('one')], [{ type: 'strong', children: [text('two')] }]],
        },
        { type: 'list', ordered: true, items: [[text('first')], [text('second')]] },
      ],
    );
  });

  it.each(['https://example.test/orders?id=1', 'http://example.test/'])(
    'should_turn_a_%s_link_into_a_link_node',
    (href) => {
      expect(parseAssistantMarkdown(`See [your orders](${href}).`)).toEqual([
        paragraph([
          text('See '),
          { type: 'link', href, children: [text('your orders')] },
          text('.'),
        ]),
      ]);
    },
  );

  it.each([
    '[click](javascript:alert(1))',
    '[x](data:text/html,hi)',
    '[mail](mailto:a@example.test)',
    '[rel](/orders)',
    '[rel](orders/1)',
  ])('should_keep_the_unsafe_or_relative_link_%s_as_literal_text', (source) => {
    const blocks = parseAssistantMarkdown(source);
    expect(has(blocks, 'link')).toBe(false);
    expect(plain(blocks)).toBe(source);
  });

  it('should_keep_an_image_as_its_literal_source', () => {
    const source = '![alt](https://x.example/y.png)';
    const blocks = parseAssistantMarkdown(source);
    expect(has(blocks, 'link')).toBe(false);
    expect(plain(blocks)).toBe(source);
  });

  it.each(['<b>x</b>', '<script>alert(1)</script>', '<img src=x onerror=alert(1)>'])(
    'should_keep_html_%s_as_literal_text',
    (source) => {
      expect(parseAssistantMarkdown(source)).toEqual([paragraph([text(source)])]);
    },
  );

  it.each([
    ['a heading', '# Heading'],
    ['a table', '| a | b |\n|---|---|'],
    ['a code fence', '```js\nalert(1)\n```'],
    ['a nested list', '- one\n  - nested'],
  ])('should_keep_%s_as_literal_text', (_name, source) => {
    expect(plain(parseAssistantMarkdown(source))).toContain(source.split('\n').at(-1)?.trim());
    const blocks = parseAssistantMarkdown(source);
    expect(blocks.every((b) => b.type === 'paragraph' || source.startsWith('- '))).toBe(true);
  });

  it('should_keep_the_nested_item_as_literal_text_in_its_own_line', () => {
    expect(parseAssistantMarkdown('- one\n  - nested')).toEqual([
      { type: 'list', ordered: false, items: [[text('one')]] },
      paragraph([text('  - nested')]),
    ]);
  });

  it('should_keep_an_unclosed_bold_literal', () => {
    expect(parseAssistantMarkdown('Your order is **shipp')).toEqual([
      paragraph([text('Your order is **shipp')]),
    ]);
  });

  it('should_return_the_same_tree_for_the_same_text', () => {
    const source = '**a** [b](https://x.example) `c`\n- d';
    expect(parseAssistantMarkdown(source)).toEqual(parseAssistantMarkdown(source));
  });

  it('should_parse_long_adversarial_text_quickly', () => {
    const source = `**${'['.repeat(20_000)}]x ${'_a'.repeat(20_000)} ${'`'.repeat(20_000)}`;
    const start = performance.now();
    const blocks = parseAssistantMarkdown(source);
    expect(performance.now() - start).toBeLessThan(1_000);
    expect(plain(blocks)).toBe(source);
  });
});
