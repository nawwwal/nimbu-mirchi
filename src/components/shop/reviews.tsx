import type { Product } from "@/data/catalog"
import { Rating } from "@/components/ui/rating"

function formatDate(iso: string) {
  return new Intl.DateTimeFormat("en-IN", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(iso))
}

export function Reviews({ product }: { product: Product }) {
  const counts = [5, 4, 3, 2, 1].map((n) => ({ n, c: product.reviews.filter((r) => r.rating === n).length }))
  const total = product.reviews.length
  if (!product.reviewCount && !total) {
    return (
      <section id="reviews" className="scroll-mt-24">
        <h2 className="font-display text-3xl">Reviews</h2>
        <p className="mt-3 text-ink-2">No reviews yet. Be the first to tell us how it fits into your home.</p>
      </section>
    )
  }
  return (
    <section id="reviews" className="scroll-mt-24">
      <h2 className="font-display text-3xl sm:text-4xl">Reviews</h2>
      <div className="mt-8 grid gap-10 lg:grid-cols-[280px_1fr] lg:gap-16">
        <div>
          <p className="font-display text-6xl tabular-nums">{product.rating.toFixed(1)}</p>
          <Rating value={product.rating} size={18} className="mt-2" />
          <p className="mt-2 text-sm text-ink-2 tabular-nums">Based on {product.reviewCount} reviews</p>
          <ul className="mt-5 space-y-1.5" aria-hidden>
            {counts.map(({ n, c }) => (
              <li key={n} className="flex items-center gap-3 text-xs text-ink-2 tabular-nums">
                <span className="w-3">{n}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-3">
                  <span className="block h-full rounded-full bg-clay" style={{ width: total ? `${(c / total) * 100}%` : 0 }} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        <ul className="divide-y divide-line border-y border-line">
          {product.reviews.map((r) => (
            <li key={r.id} className="py-6">
              <div className="flex items-center justify-between gap-4">
                <Rating value={r.rating} size={14} />
                <time dateTime={r.date} className="text-xs text-ink-3">{formatDate(r.date)}</time>
              </div>
              <h3 className="mt-3 font-medium">{r.title}</h3>
              <p className="mt-1.5 leading-relaxed text-ink-2">{r.body}</p>
              <p className="mt-3 text-sm text-ink-3">{r.author}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
