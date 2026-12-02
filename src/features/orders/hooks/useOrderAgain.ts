import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { getProduct, priceOf, type Product } from '@/shared/api/services/inventory';
import type { OrderDetail } from '@/shared/api/services/orders';
import { useCartStore } from '@/shared/store/cart';
import { ordersKeys } from '../ordersKeys';
import { productReference } from './useProductNames';

export type OrderAgainPhase = 'idle' | 'running' | 'done';

export interface OrderAgainResult {
  /** Units put in the cart. */
  readonly added: number;
  /** The items that could not be added, by product name or neutral reference. */
  readonly skipped: readonly string[];
}

export interface UseOrderAgainResult {
  readonly phase: OrderAgainPhase;
  /** What the last run did, once `done`. */
  readonly result: OrderAgainResult | null;
  readonly run: () => void;
}

/** "Order again" is offered for a decided order (CONFIRMED or CANCELLED) with items (FR-018). */
export function canOrderAgain(order: Pick<OrderDetail, 'status' | 'items'>): boolean {
  return (
    (order.status === 'CONFIRMED' || order.status === 'CANCELLED') &&
    order.items !== null &&
    order.items.length > 0
  );
}

/**
 * "Order again" (research R13): reads every product of the order fresh from the catalog and puts
 * the ones that still exist, have a usable price and stock into the cart, at the current price and
 * the ordered quantity capped by the stock. It never places an order and never uses the old price.
 */
export function useOrderAgain(order: OrderDetail): UseOrderAgainResult {
  const client = useQueryClient();
  const add = useCartStore((state) => state.add);
  const [phase, setPhase] = useState<OrderAgainPhase>('idle');
  const [result, setResult] = useState<OrderAgainResult | null>(null);
  const running = useRef(false);

  const run = useCallback(() => {
    if (running.current) return;
    running.current = true;
    setPhase('running');
    setResult(null);
    const items = order.items ?? [];
    const readAll = items.map(async (item) => {
      try {
        const product = await client.query<Product>({
          queryKey: ordersKeys.product(item.productId),
          queryFn: ({ signal }) => getProduct(item.productId, { signal }),
          staleTime: 0,
          retry: false,
        });
        return { item, product };
      } catch {
        return { item, product: null }; // Gone or unreadable: skipped by its neutral reference.
      }
    });
    void Promise.all(readAll).then((reads) => {
      let added = 0;
      const skipped: string[] = [];
      for (const { item, product } of reads) {
        const unitPrice = product ? priceOf(product) : null;
        const outcome =
          product && unitPrice
            ? add(
                {
                  productId: product.id,
                  name: product.name,
                  available: product.availableQuantity,
                  unitPrice,
                },
                item.quantity,
              )
            : null;
        if (outcome?.status === 'added') added += outcome.added;
        else skipped.push(product ? product.name : productReference(item.productId));
      }
      running.current = false;
      setResult({ added, skipped });
      setPhase('done');
    });
  }, [add, client, order.items]);

  return { phase, result, run };
}
