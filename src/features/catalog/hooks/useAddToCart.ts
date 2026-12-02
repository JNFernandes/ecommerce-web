import { useCallback } from 'react';
import { priceOf, type Product } from '@/shared/api/services/inventory';
import { useCartStore, type AddResult } from '@/shared/store/cart';
import { useUiStore } from '@/shared/store/ui';

/** Add-to-cart toasts replace each other, so only the latest add can be undone. */
const CART_ADD_GROUP = 'cart-add';

/**
 * Adds a product to the in-memory cart and says what happened (specs/002-catalog/contracts/ui.md):
 * "Added to cart" with Undo, or that all available units are already in the cart. The line keeps
 * the product's usable price (`priceOf`, `null` when it has none) as a snapshot (US-03 R4). The feature's
 * only caller of the cart's `add`, so the Shop card and the detail page behave the same.
 */
export function useAddToCart(): {
  addToCart: (product: Product, quantity?: number) => AddResult;
} {
  const add = useCartStore((state) => state.add);
  const undo = useCartStore((state) => state.undo);
  const pushToast = useUiStore((state) => state.pushToast);
  const dismissToast = useUiStore((state) => state.dismissToast);

  const addToCart = useCallback(
    (product: Product, quantity = 1): AddResult => {
      const result = add(
        {
          productId: product.id,
          name: product.name,
          available: product.availableQuantity,
          unitPrice: priceOf(product),
        },
        quantity,
      );
      if (result.status === 'added') {
        let toastId = 0;
        toastId = pushToast({
          tone: 'success',
          group: CART_ADD_GROUP,
          title: 'Added to cart',
          description: `${result.added} × ${product.name}`,
          action: {
            label: 'Undo',
            onAction: () => {
              undo(result.token);
              dismissToast(toastId);
            },
          },
        });
      } else if (result.status === 'full') {
        pushToast({
          tone: 'neutral',
          group: CART_ADD_GROUP,
          title: `All available units of ${product.name} are in your cart`,
        });
      }
      return result;
    },
    [add, undo, pushToast, dismissToast],
  );

  return { addToCart };
}
