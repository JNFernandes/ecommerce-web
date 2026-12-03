import {
  CHIP_CANCELLATION,
  CHIP_NOTIFICATIONS,
  CHIP_ORDERS,
  CHIP_OTHER,
  CHIP_PRODUCTS,
} from './copy';

/** What a tool call did, in the customer's terms (research R13). */
export type ToolLabel = 'orders' | 'products' | 'notifications' | 'cancellation' | 'other';

/** The documented chat tools (ecommerce-ai `docs/reference.md`). */
const LABELS: Readonly<Record<string, ToolLabel>> = {
  list_my_orders: 'orders',
  get_order: 'orders',
  list_products: 'products',
  get_product: 'products',
  list_my_notifications: 'notifications',
  cancel_order: 'cancellation',
};

/** The label of tool `name`; an unknown tool is `other`, never its raw name. */
export function toolLabel(name: string): ToolLabel {
  return Object.hasOwn(LABELS, name) ? (LABELS[name] ?? 'other') : 'other';
}

const CHIP_TEXT: Readonly<Record<ToolLabel, string>> = {
  orders: CHIP_ORDERS,
  products: CHIP_PRODUCTS,
  notifications: CHIP_NOTIFICATIONS,
  cancellation: CHIP_CANCELLATION,
  other: CHIP_OTHER,
};

/** The chip's words: never the tool name, its arguments or its result. */
export function toolChipText(label: ToolLabel): string {
  return CHIP_TEXT[label];
}
