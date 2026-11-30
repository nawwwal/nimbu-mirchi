import { createFileRoute, Link, notFound } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { getRequest } from "@tanstack/react-start/server"
import { useMemo, useState } from "react"
import { MinusIcon, PlusIcon } from "@phosphor-icons/react"
import { getProduct, getProductsByCategory, getCategory, type Product, type Variant } from "@/data/catalog"
import { Container } from "@/components/ui/container"
import { Price } from "@/components/ui/price"
import { Rating } from "@/components/ui/rating"
import { Button } from "@/components/ui/button"
import { Accordion } from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { ImageBox, ProductGrid, isSoldOut } from "@/components/shop/product-card"
import { OptionPicker } from "@/components/shop/option-pickers"
import { Reviews } from "@/components/shop/reviews"
import { useAddToCart } from "@/components/cart/add-to-cart"
import { pageHead } from "@/components/seo"

const getOrigin = createServerFn().handler(() => {
  try {
    return new URL(getRequest().url).origin
  } catch {
    return ""
  }
})

function buildJsonLd(p: Product, origin: string) {
  const prices = p.variants.map((v) => v.price / 100)
  const inStock = p.variants.some((v) => v.stock > 0)
  const availability = `https://schema.org/${inStock ? "InStock" : "OutOfStock"}`
  const url = `${origin}/p/${p.slug}`
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.description,
    image: [`${origin}${p.image}`],
    sku: p.variants[0]?.sku,
    url,
    category: getCategory(p.category)?.name,
    brand: { "@type": "Brand", name: "Nimbu Mirchi" },
    ...(p.reviewCount > 0
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating, reviewCount: p.reviewCount } }
      : {}),
    review: p.reviews.slice(0, 5).map((r) => ({
      "@type": "Review",
      reviewRating: { "@type": "Rating", ratingValue: r.rating },
      name: r.title,
      reviewBody: r.body,
      datePublished: r.date,
      author: { "@type": "Person", name: r.author },
    })),
    offers:
      Math.min(...prices) === Math.max(...prices)
        ? { "@type": "Offer", url, priceCurrency: "USD", price: prices[0], availability }
        : { "@type": "AggregateOffer", url, priceCurrency: "USD", lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length, availability },
  }
}

export const Route = createFileRoute("/p/$slug")({
  loader: async ({ params }) => {
    const product = getProduct(params.slug)
    if (!product) throw notFound()
    const origin = await getOrigin()
    const related = getProductsByCategory(product.category).filter((p) => p.slug !== product.slug).slice(0, 4)
    return { product, related, origin }
  },
  head: ({ loaderData }) =>
    loaderData
      ? pageHead({
          title: loaderData.product.name,
          description: loaderData.product.description.slice(0, 200),
          image: `${loaderData.origin}${loaderData.product.image}`,
          type: "product",
          jsonLd: buildJsonLd(loaderData.product, loaderData.origin),
        })
      : {},
  component: ProductPage,
})

function initialSelection(p: Product): Record<string, string> {
  const v = p.variants.find((x) => x.stock > 0) ?? p.variants[0]
  return { ...(v?.options ?? {}) }
}

function ProductPage() {
  const { product, related } = Route.useLoaderData()
  const category = getCategory(product.category)
  const [selected, setSelected] = useState<Record<string, string>>(() => initialSelection(product))
  const [qty, setQty] = useState(1)
  const { add, pending, error } = useAddToCart()

  const variant: Variant | undefined = useMemo(
    () => product.variants.find((v) => product.options.every((o) => v.options[o.name] === selected[o.name])),
    [product, selected],
  )

  function pick(name: string, value: string) {
    // Choose the in-stock variant with this value that keeps as many other selections as possible.
    const candidates = product.variants.filter((v) => v.options[name] === value && v.stock > 0)
    if (!candidates.length) return
    const score = (v: Variant) => product.options.filter((o) => o.name !== name && v.options[o.name] === selected[o.name]).length
    const best = [...candidates].sort((a, b) => score(b) - score(a))[0]
    setSelected({ ...best.options })
    setQty(1)
  }

  const soldOut = isSoldOut(product)
  const stock = variant?.stock ?? 0
  const maxQty = Math.max(1, Math.min(stock, 10))
  const canBuy = !!variant && stock > 0
  const price = variant?.price ?? product.price
  const showCompare = product.compareAtPrice && price === product.price
  const label = product.options.map((o) => selected[o.name]).filter(Boolean).join(" / ")

  async function onAdd() {
    if (!variant) return
    await add(variant.sku, qty, { name: product.name, variantLabel: label, image: product.image, price: variant.price })
  }

  return (
    <Container className="pt-5 sm:pt-8">
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-ink-3">
        <Link to="/" className="hover:text-ink">Shop</Link>
        <span className="mx-2">/</span>
        {category ? (
          <>
            <Link to="/c/$category" params={{ category: category.slug }} className="hover:text-ink">{category.name}</Link>
            <span className="mx-2">/</span>
          </>
        ) : null}
        <span className="text-ink-2">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
        <div className="lg:sticky lg:top-24 lg:self-start">
          <div className="overflow-hidden rounded-3xl">
            <ImageBox src={product.image} alt={`${product.name}, ${label || "shown in daylight"}`} eager />
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex gap-2">
            {product.isNew ? <Badge tone="moss">New</Badge> : null}
            {soldOut ? <Badge tone="ink">Sold out</Badge> : null}
          </div>
          <h1 className="font-display mt-3 text-4xl leading-tight sm:text-5xl">{product.name}</h1>
          <p className="mt-2 text-lg text-ink-2">{product.tagline}</p>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Price cents={price} compareAt={showCompare ? product.compareAtPrice : undefined} className="text-2xl" />
            {product.reviewCount > 0 ? (
              <a href="#reviews" className="rounded-full py-2 hover:underline hover:underline-offset-4">
                <Rating value={product.rating} count={product.reviewCount} />
              </a>
            ) : null}
          </div>

          <p className="mt-6 leading-relaxed text-ink-2">{product.description}</p>

          {product.options.length > 0 ? (
            <div className="mt-8 space-y-6">
              {product.options.map((o) => (
                <OptionPicker key={o.name} option={o} selected={selected[o.name]} variants={product.variants} onPick={(v) => pick(o.name, v)} />
              ))}
            </div>
          ) : null}

          <p className="mt-6 h-5 text-sm" aria-live="polite">
            {soldOut ? (
              <span className="text-ink-2">Currently sold out</span>
            ) : stock > 0 && stock <= 5 ? (
              <span className="font-medium text-clay-dark">Only {stock} left</span>
            ) : stock > 0 ? (
              <span className="text-moss">In stock · ships in 1–2 working days</span>
            ) : (
              <span className="text-ink-2">This combination is sold out</span>
            )}
          </p>

          <div className="mt-3 flex gap-3">
            <div className="flex h-13 items-center rounded-full bg-card shadow-[inset_0_0_0_1px_var(--color-line)]" role="group" aria-label="Quantity">
              <button
                type="button"
                aria-label="Decrease quantity"
                disabled={qty <= 1}
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="grid size-12 place-items-center rounded-full transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.96] disabled:text-ink-3"
              >
                <MinusIcon size={16} />
              </button>
              <span className="w-8 text-center tabular-nums" aria-live="polite">{qty}</span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={qty >= maxQty || !canBuy}
                onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                className="grid size-12 place-items-center rounded-full transition-transform duration-150 ease-[var(--ease-out)] active:scale-[0.96] disabled:text-ink-3"
              >
                <PlusIcon size={16} />
              </button>
            </div>
            <Button variant="primary" size="lg" full disabled={!canBuy || pending} onClick={onAdd} className="flex-1">
              {pending ? "Adding…" : canBuy ? "Add to bag" : "Sold out"}
            </Button>
          </div>
          {error ? (
            <p role="alert" className="mt-3 text-sm text-clay-dark">{error}</p>
          ) : null}

          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-2">
            <li>Free shipping over ₹1,499</li>
            <li>30-day returns</li>
          </ul>

          <div className="mt-8 border-t border-line">
            <Accordion title="Details" defaultOpen>
              <ul className="list-disc space-y-1 pl-5">
                {product.details.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </Accordion>
            <Accordion title="Care">
              <p>{product.care}</p>
            </Accordion>
            <Accordion title="Shipping & returns">
              <p>
                Orders ship within 1–2 working days. Free standard shipping over ₹1,499, and free reverse pickup within 30 days.{" "}
                <Link to="/shipping" className="underline underline-offset-4">Shipping</Link> ·{" "}
                <Link to="/returns" className="underline underline-offset-4">Returns</Link>
              </p>
            </Accordion>
          </div>
        </div>
      </div>

      <div className="mt-20 sm:mt-28">
        <Reviews product={product} />
      </div>

      {related.length ? (
        <section className="mt-20 sm:mt-28">
          <h2 className="font-display mb-8 text-3xl sm:text-4xl">You may also like</h2>
          <ProductGrid products={related} />
        </section>
      ) : null}
    </Container>
  )
}
