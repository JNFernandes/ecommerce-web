import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ApiError } from '@/shared/api/errors';
import { useDebouncedValue } from '@/shared/lib/useDebouncedValue';
import type { ProductLinkState } from '../components/ProductCard';
import { shopLinkState } from '../lib/backToShop';
import { shopResults, type ShopResults } from '../lib/shopResults';
import {
  parseShopView,
  SEARCH_MAX_LENGTH,
  toSearchParams,
  withChange,
  type ShopSort,
  type ShopView,
} from '../lib/shopView';
import { useCatalog } from './useCatalog';

export type ShopState =
  | { readonly status: 'loading' }
  | {
      readonly status: 'error';
      readonly requestId?: string | undefined;
      readonly retry: () => void;
    }
  | { readonly status: 'emptyCatalog' }
  | { readonly status: 'noMatches'; readonly results: ShopResults }
  | { readonly status: 'success'; readonly results: ShopResults };

/** The Shop's view model (specs/002-catalog/contracts/catalog-module.md). */
export interface ShopModel {
  readonly view: ShopView;
  /** The search input's live text; it reaches the address once it settles. */
  readonly searchText: string;
  readonly setSearchText: (text: string) => void;
  readonly setInStockOnly: (value: boolean) => void;
  readonly setSort: (sort: ShopSort) => void;
  /** The address of page `page` of the current view, for `Pagination`. */
  readonly pageHref: (page: number) => string;
  /** Back to the default Shop: empties the search and focuses it. */
  readonly clearFilters: () => void;
  readonly searchRef: RefObject<HTMLInputElement | null>;
  /** The result count line, focused after a page change. */
  readonly resultsRef: RefObject<HTMLParagraphElement | null>;
  readonly state: ShopState;
  readonly linkState: ProductLinkState;
}

/** The search as the address keeps it: trimmed and capped. */
function normaliseSearch(text: string): string {
  return text.trim().slice(0, SEARCH_MAX_LENGTH);
}

function queryString(view: ShopView): string {
  const params = toSearchParams(view).toString();
  return params === '' ? '' : `?${params}`;
}

/**
 * Reads the Shop view from the address and writes changes back: search text settles for 250 ms
 * and replaces the history entry, the stock filter and sort push a new one, and a non-canonical
 * address is rewritten once (with replace). Maps the catalog query and the view to the Shop state.
 */
export function useShop(): ShopModel {
  const location = useLocation();
  const navigate = useNavigate();
  const { pathname, search } = location;
  const view = useMemo(() => parseShopView(new URLSearchParams(search)), [search]);
  const canonical = queryString(view);

  // `flushSync` instead of the router's default transition: the toolbar's controls are driven by
  // the address, so a transition would show the old value (e.g. an unticked box) for a moment.
  const go = useCallback(
    (next: ShopView, replace = false) => {
      void navigate({ pathname, search: queryString(next) }, { replace, flushSync: true });
    },
    [navigate, pathname],
  );

  // Canonicalise the address once: malformed or unknown params are replaced by the parsed view.
  useEffect(() => {
    if (new URLSearchParams(search).toString() !== canonical.slice(1)) {
      void navigate({ pathname, search: canonical }, { replace: true });
    }
  }, [search, canonical, navigate, pathname]);

  // The input's text, re-seeded when the address's search changes from outside (back/forward,
  // Clear filters), but not when it is only the settled form of what is being typed.
  const [searchText, setSearchText] = useState(view.q);
  const [seededQ, setSeededQ] = useState(view.q);
  if (view.q !== seededQ) {
    setSeededQ(view.q);
    if (normaliseSearch(searchText) !== view.q) setSearchText(view.q);
  }

  const settled = useDebouncedValue(searchText);
  useEffect(() => {
    // Only a settled input is written; a re-seed waits for the debounce to catch up instead.
    if (settled !== searchText) return;
    const q = normaliseSearch(settled);
    if (q !== view.q) go(withChange(view, { q }), true);
  }, [settled, searchText, view, go]);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLParagraphElement | null>(null);

  // After a page change (and nothing else), move focus to the count so the new page is read from
  // the top.
  const shownView = useRef(view);
  useEffect(() => {
    const previous = shownView.current;
    shownView.current = view;
    const onlyPageChanged =
      previous.page !== view.page &&
      previous.q === view.q &&
      previous.inStockOnly === view.inStockOnly &&
      previous.sort === view.sort;
    if (!onlyPageChanged) return;
    const count = resultsRef.current;
    if (!count) return;
    count.focus();
    count.scrollIntoView({ block: 'start' });
  }, [view]);

  const catalog = useCatalog();
  const results = useMemo(
    () => (catalog.data ? shopResults(catalog.data, view) : null),
    [catalog.data, view],
  );

  const { refetch } = catalog;
  const retry = useCallback(() => {
    void refetch();
  }, [refetch]);

  // A failed background refresh keeps showing the products already loaded.
  let state: ShopState;
  if (!results) {
    state = catalog.isError
      ? {
          status: 'error',
          requestId: catalog.error instanceof ApiError ? catalog.error.requestId : undefined,
          retry,
        }
      : { status: 'loading' };
  } else if (results.catalogEmpty) {
    state = { status: 'emptyCatalog' };
  } else if (results.matchCount === 0) {
    state = { status: 'noMatches', results };
  } else {
    state = { status: 'success', results };
  }

  return {
    view,
    searchText,
    setSearchText,
    setInStockOnly: (value) => {
      go(withChange(view, { inStockOnly: value }));
    },
    setSort: (sort) => {
      go(withChange(view, { sort }));
    },
    pageHref: (page) => `${pathname}${queryString({ ...view, page })}`,
    clearFilters: () => {
      void navigate(pathname);
      setSearchText('');
      searchRef.current?.focus();
    },
    searchRef,
    resultsRef,
    state,
    linkState: shopLinkState(canonical),
  };
}
