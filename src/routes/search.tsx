import { createFileRoute } from "@tanstack/react-router"
import { useMemo, useState, type FormEvent } from "react"
import { MagnifyingGlassIcon } from "@phosphor-icons/react"
import { searchProducts, type SortKey } from "@/data/catalog"
import { Container } from "@/components/ui/container"
import { ProductGrid } from "@/components/shop/product-card"
import { ListingControls, parseSort } from "@/components/shop/listing-controls"
import { CategoryChips, EmptyState } from "@/components/shop/empty-state"
import { pageHead } from "@/components/seo"

interface Search {
  q?: string
  sort?: SortKey
  maxPrice?: number
  inStock?: boolean
}

const suggestions = ["brass", "terracotta", "kansa", "lamp", "dhurrie", "planter"]

export const Route = createFileRoute("/search")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    q: typeof s.q === "string" ? s.q : undefined,
    sort: s.sort && parseSort(s.sort) !== "featured" ? parseSort(s.sort) : undefined,
    maxPrice: Number(s.maxPrice) > 0 ? Number(s.maxPrice) : undefined,
    inStock: s.inStock === true || s.inStock === "true" ? true : undefined,
  }),
  head: () => pageHead({ title: "Search", description: "Search brass, terracotta, block-print cotton, lighting and more at Nimbu Mirchi" }),
  component: SearchPage,
})

function SearchPage() {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const q = (search.q ?? "").trim()
  const sort = search.sort ?? "featured"
  const maxPrice = search.maxPrice ?? 0
  const inStock = search.inStock ?? false
  const [draft, setDraft] = useState(q)

  const items = useMemo(
    () => searchProducts({ q, sort, maxPrice: maxPrice || undefined, inStock }),
    [q, sort, maxPrice, inStock],
  )

  function submit(e: FormEvent) {
    e.preventDefault()
    void navigate({ search: (prev) => ({ ...prev, q: draft.trim() || undefined }) })
  }

  return (
    <Container className="pt-10 pb-4 sm:pt-16">
      <h1 className="font-display text-4xl sm:text-5xl">{q ? <>Results for &ldquo;{q}&rdquo;</> : "Everything in the shop"}</h1>
      <form onSubmit={submit} role="search" className="relative mt-6 max-w-xl">
        <MagnifyingGlassIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" />
        <input
          type="search"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Search the shop"
          aria-label="Search the shop"
          className="h-12 w-full rounded-full bg-card pr-5 pl-11 text-base shadow-[inset_0_0_0_1px_var(--color-line)] placeholder:text-ink-3 focus-visible:shadow-[inset_0_0_0_2px_var(--color-clay)] focus-visible:outline-none"
        />
      </form>
      <div className="mt-10">
        <ListingControls
          sort={sort}
          maxPrice={maxPrice}
          inStock={inStock}
          count={items.length}
          onChange={(next) =>
            void navigate({
              search: (prev) => ({
                ...prev,
                ...(next.sort !== undefined ? { sort: next.sort === "featured" ? undefined : next.sort } : {}),
                ...(next.maxPrice !== undefined ? { maxPrice: next.maxPrice || undefined } : {}),
                ...(next.inStock !== undefined ? { inStock: next.inStock || undefined } : {}),
              }),
              replace: true,
              resetScroll: false,
            })
          }
        />
        {items.length ? (
          <ProductGrid products={items} />
        ) : (
          <EmptyState title={`No matches for “${q}”`} body="Check the spelling, try a more general word, or start from one of the rooms below.">
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setDraft(s)
                    void navigate({ search: { q: s } })
                  }}
                  className="inline-flex h-11 items-center rounded-full bg-ink px-4 text-sm text-paper transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.96]"
                >
                  {s}
                </button>
              ))}
            </div>
            <CategoryChips />
          </EmptyState>
        )}
      </div>
    </Container>
  )
}
