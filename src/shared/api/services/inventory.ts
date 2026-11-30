/**
 * ecommerce-inventory (`ecommerce-inventory/README.md`): the public catalog behind the gateway at
 * `/api/inventory/products`. Functions arrive with the catalog stories.
 */
export const inventoryPaths = {
  products: () => '/inventory/products',
  product: (id: string) => `/inventory/products/${encodeURIComponent(id)}`,
} as const;
