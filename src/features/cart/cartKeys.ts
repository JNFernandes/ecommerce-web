/** The cart feature's TanStack Query key factory: stock reads of the products in the cart. */
export const cartKeys = {
  all: ['cart'] as const,
  stock: (id: string) => ['cart', 'stock', id] as const,
};
