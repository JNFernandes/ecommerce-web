import { describe, expect, it } from 'vitest';
import { toolChipText, toolLabel, type ToolLabel } from './tools';

describe('toolLabel', () => {
  it.each([
    ['list_my_orders', 'orders'],
    ['get_order', 'orders'],
    ['list_products', 'products'],
    ['get_product', 'products'],
    ['list_my_notifications', 'notifications'],
    ['cancel_order', 'cancellation'],
  ] as const)('should_label_%s_as_%s', (name, label) => {
    expect(toolLabel(name)).toBe(label);
  });

  it.each(['something_new', '', '__proto__', 'constructor', 'toString'])(
    'should_label_an_unknown_tool_%j_as_other',
    (name) => {
      expect(toolLabel(name)).toBe('other');
    },
  );
});

describe('toolChipText', () => {
  it.each<[ToolLabel, string]>([
    ['orders', 'Looked up your orders'],
    ['products', 'Checked product stock'],
    ['notifications', 'Read your notifications'],
    ['cancellation', 'Prepared a cancellation for your approval'],
    ['other', 'Looked something up'],
  ])('should_describe_%s_in_plain_words', (label, text) => {
    expect(toolChipText(label)).toBe(text);
  });
});
