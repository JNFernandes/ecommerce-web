import { Link } from 'react-router';
import type { Product } from '@/shared/api/services/inventory';
import { canAdd, stockStateOf } from '@/shared/lib/stock';
import { Button } from '@/shared/ui/Button';
import { ProductPlate } from '@/shared/ui/ProductPlate';
import { StockBadge } from '@/shared/ui/StockBadge';
import { ProductPrice } from './ProductPrice';

/** Router state carried on product links, so the detail page can return to the same Shop view. */
export interface ProductLinkState {
  readonly shopSearch: string;
}

export interface ProductCardProps {
  readonly product: Product;
  readonly linkState: ProductLinkState;
  /** Adds the product to the cart. */
  readonly onAdd: (product: Product) => void;
}

/** One product in the Shop grid: plate, SKU, name link, price, stock badge and Add to cart. */
export function ProductCard({ product, linkState, onAdd }: ProductCardProps) {
  const stock = stockStateOf(product.availableQuantity);
  const addable = canAdd(stock);
  return (
    <li className="flex">
      <article className="flex w-full flex-col gap-3 rounded-panel border border-line bg-paper p-4">
        <ProductPlate name={product.name} dimmed={stock.kind === 'soldOut'} />
        <p className="text-sm text-ink-soft">SKU {product.id}</p>
        <h2 className="text-lg font-semibold text-ink">
          <Link
            to={`/products/${encodeURIComponent(product.id)}`}
            state={linkState}
            className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
          >
            {product.name}
          </Link>
        </h2>
        <ProductPrice product={product} />
        <StockBadge state={stock} className="self-start" />
        <Button
          className="mt-auto min-h-11 w-full"
          disabled={!addable}
          onClick={() => {
            onAdd(product);
          }}
        >
          {/* One flex item, so the hidden name does not split the visible words around the gap.
              WCAG 2.5.3: "Add … to cart" stays part of the accessible name. */}
          <span>
            Add <span className="sr-only">{product.name}</span> to cart
          </span>
        </Button>
      </article>
    </li>
  );
}
