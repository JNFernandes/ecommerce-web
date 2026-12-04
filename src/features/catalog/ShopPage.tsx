import type { RefObject } from 'react';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { PageTitle } from '@/shared/ui/PageTitle';
import { Pagination } from '@/shared/ui/Pagination';
import type { ProductLinkState } from './components/ProductCard';
import { ProductGrid, ProductGridSkeleton } from './components/ProductGrid';
import { ResultCount } from './components/ResultCount';
import { ShopToolbar } from './components/ShopToolbar';
import { useAddToCart } from './hooks/useAddToCart';
import { useShop, type ShopState } from './hooks/useShop';

/**
 * `/`: the Shop, the home page for everyone (specs/002-catalog/contracts/ui.md). Search, "In stock
 * only" and sort above a paged grid of product cards, all held in the address. Shows the states
 * loading after 300 ms, empty catalog, no matches, error with retry and success. The results
 * region keeps the height of one card row in every state so nothing shifts (research R17).
 */
export function ShopPage() {
  const {
    view,
    searchText,
    setSearchText,
    setInStockOnly,
    setSort,
    pageHref,
    clearFilters,
    searchRef,
    resultsRef,
    state,
    linkState,
  } = useShop();
  return (
    <section className="flex flex-col gap-6">
      <PageTitle page="Shop" />
      <h1 tabIndex={-1} className="text-2xl font-semibold text-ink">
        Shop
      </h1>
      {/* Kept (disabled) through loading and error so the results never move when the request
          settles (CLS); only an empty catalog has nothing to search. */}
      {state.status === 'emptyCatalog' ? null : (
        <ShopToolbar
          searchText={searchText}
          onSearchTextChange={setSearchText}
          inStockOnly={view.inStockOnly}
          onInStockOnlyChange={setInStockOnly}
          sort={view.sort}
          onSortChange={setSort}
          searchRef={searchRef}
          disabled={state.status === 'loading' || state.status === 'error'}
        />
      )}
      <div className="flex min-h-96 flex-col gap-4">
        <ShopResults
          state={state}
          resultsRef={resultsRef}
          linkState={linkState}
          pageHref={pageHref}
          onClearFilters={clearFilters}
        />
      </div>
    </section>
  );
}

interface ShopResultsProps {
  readonly state: ShopState;
  readonly resultsRef: RefObject<HTMLParagraphElement | null>;
  readonly linkState: ProductLinkState;
  readonly pageHref: (page: number) => string;
  readonly onClearFilters: () => void;
}

/** Count, truncation note, results and pages for the current state. */
function ShopResults({ state, resultsRef, linkState, pageHref, onClearFilters }: ShopResultsProps) {
  const { addToCart } = useAddToCart();
  switch (state.status) {
    case 'loading':
      return <ProductGridSkeleton />;
    case 'error':
      return (
        <ErrorState
          title="Products couldn't be loaded"
          description="Check your connection and try again."
          requestId={state.requestId}
          onRetry={state.retry}
        />
      );
    case 'emptyCatalog':
      return (
        <EmptyState
          title="No products yet"
          description="Products will appear here as soon as the shop adds them."
        />
      );
    case 'noMatches':
    case 'success': {
      const { results } = state;
      return (
        <>
          <ResultCount ref={resultsRef} count={results.matchCount} />
          {results.truncated ? (
            <p className="text-sm text-ink-soft">
              Showing the first {results.truncated.shown} of {results.truncated.total} products.
              Search and filters apply to these.
            </p>
          ) : null}
          {state.status === 'noMatches' ? (
            <EmptyState
              title="No products match your search"
              description="Try a different name or SKU, or show products that are sold out."
              action={
                <Button variant="outline" onClick={onClearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <>
              <ProductGrid
                products={results.products}
                linkState={linkState}
                onAdd={(product) => {
                  addToCart(product);
                }}
              />
              <Pagination page={results.page} pageCount={results.pageCount} hrefFor={pageHref} />
            </>
          )}
        </>
      );
    }
  }
}
