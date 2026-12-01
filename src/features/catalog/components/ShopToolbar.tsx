import type { RefObject } from 'react';
import { Checkbox } from '@/shared/ui/Checkbox';
import { SearchField } from '@/shared/ui/SearchField';
import { Select } from '@/shared/ui/Select';
import type { ShopSort } from '../lib/shopView';
import { SEARCH_MAX_LENGTH } from '../lib/shopView';

export interface ShopToolbarProps {
  readonly searchText: string;
  readonly onSearchTextChange: (text: string) => void;
  readonly inStockOnly: boolean;
  readonly onInStockOnlyChange: (value: boolean) => void;
  readonly sort: ShopSort;
  readonly onSortChange: (sort: ShopSort) => void;
  readonly searchRef: RefObject<HTMLInputElement | null>;
  /** True while the catalog loads. */
  readonly disabled?: boolean;
}

const SORT_OPTIONS: readonly { readonly value: ShopSort; readonly label: string }[] = [
  { value: 'featured', label: 'Featured' },
  { value: 'name-asc', label: 'Name A–Z' },
  { value: 'name-desc', label: 'Name Z–A' },
];

function isShopSort(value: string): value is ShopSort {
  return SORT_OPTIONS.some((option) => option.value === value);
}

/**
 * The Shop's search, "In stock only" filter and sort (render only). Stacked on narrow screens,
 * one row from `sm` with the search growing.
 */
export function ShopToolbar({
  searchText,
  onSearchTextChange,
  inStockOnly,
  onInStockOnlyChange,
  sort,
  onSortChange,
  searchRef,
  disabled = false,
}: ShopToolbarProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-4">
      <SearchField
        ref={searchRef}
        label="Search products"
        placeholder="Name or SKU"
        maxLength={SEARCH_MAX_LENGTH}
        autoComplete="off"
        value={searchText}
        disabled={disabled}
        className="sm:flex-1"
        onChange={(event) => {
          onSearchTextChange(event.target.value);
        }}
      />
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <Checkbox
          label="In stock only"
          checked={inStockOnly}
          disabled={disabled}
          onChange={(event) => {
            onInStockOnlyChange(event.target.checked);
          }}
        />
        <Select
          label="Sort by"
          value={sort}
          disabled={disabled}
          onChange={(event) => {
            if (isShopSort(event.target.value)) onSortChange(event.target.value);
          }}
        >
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}
