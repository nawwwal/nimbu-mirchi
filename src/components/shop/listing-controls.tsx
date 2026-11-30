import { Select } from "@/components/ui/field"
import type { SortKey } from "@/data/catalog"

export const sortOptions: { value: SortKey; label: string }[] = [
  { value: "featured", label: "Featured" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "rating", label: "Top rated" },
  { value: "new", label: "Newest" },
]

export const priceOptions = [
  { value: 0, label: "Any price" },
  { value: 50000, label: "Under ₹500" },
  { value: 100000, label: "Under ₹1,000" },
  { value: 250000, label: "Under ₹2,500" },
  { value: 500000, label: "Under ₹5,000" },
]

export function parseSort(v: unknown): SortKey {
  return sortOptions.some((o) => o.value === v) ? (v as SortKey) : "featured"
}

export function ListingControls({
  sort,
  maxPrice,
  inStock,
  onChange,
  count,
}: {
  sort: SortKey
  maxPrice: number
  inStock: boolean
  count: number
  onChange: (next: { sort?: SortKey; maxPrice?: number; inStock?: boolean }) => void
}) {
  return (
    <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 border-y border-line py-3.5">
      <p className="mr-auto text-sm text-ink-2 tabular-nums" aria-live="polite">
        {count} {count === 1 ? "piece" : "pieces"}
      </p>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm select-none">
        <input
          type="checkbox"
          checked={inStock}
          onChange={(e) => onChange({ inStock: e.target.checked })}
          className="size-[18px] cursor-pointer rounded accent-[var(--color-clay)]"
        />
        In stock only
      </label>
      <Select
        aria-label="Filter by price"
        value={maxPrice}
        onChange={(e) => onChange({ maxPrice: Number(e.target.value) })}
        className="w-[9.5rem]"
      >
        {priceOptions.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </Select>
      <Select aria-label="Sort by" value={sort} onChange={(e) => onChange({ sort: e.target.value as SortKey })} className="w-[12rem]">
        {sortOptions.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </Select>
    </div>
  )
}
