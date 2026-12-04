import { useId, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { clampQuantity } from '@/shared/lib/quantity';
import { Button } from '@/shared/ui/Button';
import { buttonBase, BUTTON_VARIANTS } from '@/shared/ui/buttonStyles';
import { ErrorState } from '@/shared/ui/ErrorState';
import { ArrowLeftIcon } from '@/shared/ui/icons';
import { PageTitle } from '@/shared/ui/PageTitle';
import { ProductPlate } from '@/shared/ui/ProductPlate';
import { QuantityStepper } from '@/shared/ui/QuantityStepper';
import { LoadingRegion, Skeleton } from '@/shared/ui/Skeleton';
import { StockBadge } from '@/shared/ui/StockBadge';
import { ProductPrice } from './components/ProductPrice';
import { useAddToCart } from './hooks/useAddToCart';
import { useProduct, type BlockedReason, type ProductView } from './hooks/useProduct';
import { backToShopHref } from './lib/backToShop';

const BLOCKED_REASONS: Record<BlockedReason, string> = {
  soldOut: 'This product is sold out.',
  unknown: "Availability is unknown right now, so this product can't be added.",
  allInCart: 'All available units are in your cart.',
};

const headingClasses = 'text-2xl font-semibold text-ink';

/**
 * `/products/:productId`: one product, public and deep-linkable (specs/002-catalog/contracts/ui.md).
 * Name, SKU, price, stock, a quantity stepper capped by what can still be added and Add to cart, with a
 * visible reason when adding is blocked; loading, not-found and error states.
 */
export function ProductPage() {
  const { productId = '' } = useParams();
  const location = useLocation();
  const view = useProduct(productId);
  const backHref = backToShopHref(location.state);

  if (view.status === 'notFound') return <ProductNotFound />;
  return (
    <section className="flex flex-col gap-6">
      <Link
        to={backHref}
        className="inline-flex min-h-11 items-center gap-2 self-start rounded-control text-sm font-semibold text-spruce underline-offset-4 hover:underline"
      >
        <ArrowLeftIcon className="size-5" />
        Back to shop
      </Link>
      <ProductContent view={view} />
    </section>
  );
}

function ProductContent({ view }: { readonly view: Exclude<ProductView, { status: 'notFound' }> }) {
  switch (view.status) {
    case 'loading':
      return (
        <>
          <PageTitle page="Product" />
          <h1 tabIndex={-1} className="sr-only">
            Product
          </h1>
          <ProductSkeleton />
        </>
      );
    case 'error':
      return (
        <>
          <PageTitle page="Product" />
          <h1 tabIndex={-1} className={headingClasses}>
            Product
          </h1>
          <ErrorState
            title="This product couldn't be loaded"
            description="Check your connection and try again."
            requestId={view.requestId}
            onRetry={view.retry}
          />
        </>
      );
    case 'success':
      return <ProductDetails view={view} />;
  }
}

/** The loaded product: plate beside the details from `sm`, above them on narrow screens. */
function ProductDetails({ view }: { readonly view: Extract<ProductView, { status: 'success' }> }) {
  const { product, stock, inCart, addable, blockedReason } = view;
  const { addToCart } = useAddToCart();
  const reasonId = useId();
  const [chosen, setChosen] = useState(1);
  const max = Math.max(1, addable);
  // The cart can change elsewhere: the shown value always stays within what can still be added.
  const quantity = clampQuantity(chosen, 1, max);
  const blocked = addable === 0;
  return (
    <div className="grid gap-6 sm:grid-cols-2 sm:items-start">
      <PageTitle page={product.name} />
      <ProductPlate
        name={product.name}
        dimmed={stock.kind === 'soldOut'}
        className="max-w-sm text-5xl sm:max-w-none"
      />
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <h1 tabIndex={-1} className={headingClasses}>
            {product.name}
          </h1>
          <p className="text-sm text-ink-soft">SKU {product.id}</p>
          <ProductPrice product={product} className="text-2xl" />
          <StockBadge state={stock} className="self-start" />
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <QuantityStepper
            label="Quantity"
            value={quantity}
            min={1}
            max={max}
            disabled={blocked}
            onChange={setChosen}
          />
          <Button
            className="min-h-11"
            aria-describedby={blockedReason ? reasonId : undefined}
            disabled={blocked}
            onClick={() => {
              const result = addToCart(product, quantity);
              if (result.status === 'added') setChosen(1);
            }}
          >
            <span>
              Add <span className="sr-only">{product.name}</span> to cart
            </span>
          </Button>
        </div>
        {blockedReason ? (
          <p id={reasonId} className="text-sm text-ink-soft">
            {BLOCKED_REASONS[blockedReason]}
          </p>
        ) : null}
        {inCart > 0 && !blocked ? (
          <p className="text-sm text-ink-soft">{inCart} already in your cart.</p>
        ) : null}
      </div>
    </div>
  );
}

/** After 300 ms: plate, heading, badge and control skeletons in the final layout. */
function ProductSkeleton() {
  return (
    <LoadingRegion label="Loading the product">
      <div className="grid gap-6 sm:grid-cols-2 sm:items-start">
        <Skeleton className="aspect-square w-full max-w-sm rounded-image sm:max-w-none" />
        <div className="flex flex-col gap-4">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-7 w-28 rounded-full" />
          <div className="flex flex-wrap items-end gap-4">
            <Skeleton className="h-16 w-36" />
            <Skeleton className="h-11 w-32" />
          </div>
        </div>
      </div>
    </LoadingRegion>
  );
}

/** Unknown or refused id: no id and no server text on screen. */
function ProductNotFound() {
  return (
    <section className="flex flex-col items-start gap-4">
      <PageTitle page="Product" />
      <h1 tabIndex={-1} className={headingClasses}>
        Product not found
      </h1>
      <p className="max-w-prose text-base text-ink-soft">
        This product isn&apos;t in the shop. It may have been removed, or the link may be wrong.
      </p>
      <Link to="/" className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}>
        Back to shop
      </Link>
    </section>
  );
}
