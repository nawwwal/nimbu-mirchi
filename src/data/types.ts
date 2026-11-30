/** Shared catalog types. Every door (HTML, Markdown, REST, MCP, WebMCP) reads these. */

export type CategorySlug =
  | "tableware"
  | "kitchen"
  | "living"
  | "bed-bath"
  | "lighting"
  | "outdoor"

export interface Category {
  slug: CategorySlug
  name: string
  /** One-sentence description shown on the category page. */
  blurb: string
  /** Path under /public, e.g. "/images/categories/tableware.webp" */
  image: string
}

export interface ProductOption {
  /** e.g. "Colour" or "Size" */
  name: string
  values: string[]
}

export interface Variant {
  /** Unique across the catalog, e.g. "PEB-MUG-BLU-M" */
  sku: string
  /** Option name → value, e.g. { Colour: "Blue", Size: "M" } */
  options: Record<string, string>
  /** Price in cents for this variant. */
  price: number
  /** Units in stock. 0 = sold out. */
  stock: number
}

export interface Review {
  id: string
  author: string
  rating: 1 | 2 | 3 | 4 | 5
  title: string
  body: string
  /** ISO date */
  date: string
}

export interface Product {
  slug: string
  name: string
  category: CategorySlug
  /** Short line under the name on cards. */
  tagline: string
  /** 2–4 sentences. */
  description: string
  /** Bullet facts: dimensions, capacity, materials, origin. */
  details: string[]
  care: string
  /** Lowest variant price in cents (for cards / sorting). */
  price: number
  /** Optional "was" price in cents. */
  compareAtPrice?: number
  options: ProductOption[]
  variants: Variant[]
  /** Path under /public, e.g. "/images/products/nimbu-mirchi-door-charm.webp" (4:3). */
  image: string
  rating: number
  reviewCount: number
  reviews: Review[]
  tags: string[]
  featured?: boolean
  isNew?: boolean
}
