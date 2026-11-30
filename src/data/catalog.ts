import { categories } from "./categories"
import { products } from "./products"
import type { CategorySlug, Product, Variant } from "./types"

export { categories, products }
export type * from "./types"

export function getCategory(slug: string) {
  return categories.find((c) => c.slug === slug)
}

export function getProduct(slug: string) {
  return products.find((p) => p.slug === slug)
}

export function getProductsByCategory(slug: CategorySlug) {
  return products.filter((p) => p.category === slug)
}

export function findVariant(sku: string): { product: Product; variant: Variant } | undefined {
  for (const product of products) {
    const variant = product.variants.find((v) => v.sku === sku)
    if (variant) return { product, variant }
  }
  return undefined
}

export type SortKey = "featured" | "price-asc" | "price-desc" | "rating" | "new"

export function searchProducts(opts: {
  q?: string
  category?: CategorySlug
  maxPrice?: number
  inStock?: boolean
  sort?: SortKey
}): Product[] {
  const terms = (opts.q ?? "").toLowerCase().split(/\s+/).filter(Boolean)
  let list = products.filter((p) => {
    if (opts.category && p.category !== opts.category) return false
    if (opts.maxPrice != null && p.price > opts.maxPrice) return false
    if (opts.inStock && !p.variants.some((v) => v.stock > 0)) return false
    if (!terms.length) return true
    const hay = [
      p.name,
      p.tagline,
      p.description,
      p.category,
      ...p.tags,
      ...p.options.flatMap((o) => o.values),
    ]
      .join(" ")
      .toLowerCase()
    return terms.every((t) => hay.includes(t))
  })
  switch (opts.sort) {
    case "price-asc":
      list = [...list].sort((a, b) => a.price - b.price)
      break
    case "price-desc":
      list = [...list].sort((a, b) => b.price - a.price)
      break
    case "rating":
      list = [...list].sort((a, b) => b.rating - a.rating)
      break
    case "new":
      list = [...list].sort((a, b) => Number(!!b.isNew) - Number(!!a.isNew))
      break
    default:
      list = [...list].sort((a, b) => Number(!!b.featured) - Number(!!a.featured))
  }
  return list
}

export function formatPrice(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: paise % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(paise / 100)
}
