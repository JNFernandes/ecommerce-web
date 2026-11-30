/**
 * ecommerce-orders (`ecommerce-orders/README.md`, `docs/schema.gql`): REST writes behind the
 * gateway at `/api/orders`, reads through GraphQL at `/api/graphql` (see `../graphql.ts`).
 * Functions arrive with the checkout and order stories.
 */
export const ordersPaths = {
  place: () => '/orders',
  cancel: (orderId: string) => `/orders/${encodeURIComponent(orderId)}/cancel`,
  confirm: (orderId: string) => `/orders/${encodeURIComponent(orderId)}/confirm`,
} as const;

/** Order statuses documented by Orders; any other value renders a neutral fallback. */
export const ORDER_STATUSES = ['PENDING', 'CONFIRMED', 'CANCELLED'] as const;
