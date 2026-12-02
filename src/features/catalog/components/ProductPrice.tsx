import { priceOf, type Product } from '@/shared/api/services/inventory';
import { formatMoney } from '@/shared/lib/money';

export interface ProductPriceProps {
  readonly product: Pick<Product, 'price'>;
  readonly className?: string;
}

/**
 * The product's list price (US-05, read through `priceOf`), or "Price unavailable" when Inventory
 * has none or one the app can't use. The same wording the cart line uses.
 */
export function ProductPrice({ product, className = 'text-lg' }: ProductPriceProps) {
  const price = priceOf(product);
  if (!price) return <p className={`${className} text-ink-soft`}>Price unavailable</p>;
  return (
    <p className={`${className} text-ink`}>
      <span className="sr-only">Price </span>
      <span className="font-semibold">{formatMoney(price)}</span>
    </p>
  );
}
