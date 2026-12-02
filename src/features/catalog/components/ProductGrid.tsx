import type { Product } from '@/shared/api/services/inventory';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { ProductCard, type ProductLinkState } from './ProductCard';

export interface ProductGridProps {
  readonly products: readonly Product[];
  readonly linkState: ProductLinkState;
  readonly onAdd: (product: Product) => void;
}

/** The Shop's results: a list of product cards in a responsive grid (`grid-products`). */
export function ProductGrid({ products, linkState, onAdd }: ProductGridProps) {
  return (
    <ul className="grid grid-products gap-4">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} linkState={linkState} onAdd={onAdd} />
      ))}
    </ul>
  );
}

const SKELETON_CARDS = 8;

/**
 * The grid's loading state: after 300 ms, eight card-shaped skeletons in the same grid and card
 * structure, so the products replace them in place without layout shift.
 */
export function ProductGridSkeleton() {
  return (
    <LoadingRegion label="Loading products">
      <div className="grid grid-products gap-4">
        {Array.from({ length: SKELETON_CARDS }, (_, index) => (
          <div
            key={index}
            className="flex flex-col gap-3 rounded-panel border border-line bg-paper p-4"
          >
            <Skeleton className="aspect-square w-full rounded-image" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-7 w-24 rounded-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
