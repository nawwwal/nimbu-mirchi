import { and, eq, inArray, isNull, sql } from "drizzle-orm"
import { db } from "@/db"
import { cartItems, carts } from "@/db/schema"
import { findVariant } from "@/data/catalog"
import { getAvailability } from "./catalog"
import { newId, ShopError } from "./errors"

/** Identifies whose cart to use. A signed-in user wins over a guest cart id. */
export interface CartOwner {
  userId?: string | null
  guestCartId?: string | null
}

const MAX_QTY = 20

export interface CartLine {
  sku: string
  productSlug: string
  name: string
  options: Record<string, string>
  unitPrice: number
  qty: number
  lineTotal: number
  image: string
  available: number
  inStock: boolean
  /** Set when the line can't be fulfilled as-is, e.g. "Only 2 left". */
  issue: string | null
}

export interface CartView {
  /** Guest cart id; callers set the `pb_cart` cookie to this when it differs from the request's. */
  cartId: string | null
  lines: CartLine[]
  itemCount: number
  subtotal: number
  hasIssues: boolean
}

async function findCart(owner: CartOwner) {
  if (owner.userId) {
    return db.select().from(carts).where(eq(carts.userId, owner.userId)).get()
  }
  if (owner.guestCartId) {
    const c = await db.select().from(carts).where(eq(carts.id, owner.guestCartId)).get()
    // A guest cookie must never expose a cart that belongs to an account.
    return c && !c.userId ? c : undefined
  }
  return undefined
}

async function ensureCart(owner: CartOwner) {
  const existing = await findCart(owner)
  if (existing) return existing
  const id = newId()
  await db.insert(carts).values({ id, userId: owner.userId ?? null })
  return (await db.select().from(carts).where(eq(carts.id, id)).get())!
}

const touch = (cartId: string) =>
  db.update(carts).set({ updatedAt: Date.now() }).where(eq(carts.id, cartId))

function ownedCart(owner: CartOwner) {
  if (owner.userId) return eq(carts.userId, owner.userId)
  if (owner.guestCartId) return and(eq(carts.id, owner.guestCartId), isNull(carts.userId))
  return undefined
}

export async function getCart(owner: CartOwner): Promise<CartView> {
  const match = ownedCart(owner)
  const rows = match
    ? await db.select({ cartId: carts.id, item: cartItems }).from(carts).leftJoin(cartItems, eq(cartItems.cartId, carts.id)).where(match).all()
    : []
  const cartId = rows[0]?.cartId
  if (!cartId) return { cartId: null, lines: [], itemCount: 0, subtotal: 0, hasIssues: false }
  const items = rows.flatMap((r) => (r.item ? [r.item] : []))
  const avail = items.length ? await getAvailability(items.map((i) => i.sku)) : new Map<string, number>()
  const lines: CartLine[] = []
  for (const it of items.sort((a, b) => a.addedAt - b.addedAt)) {
    const hit = findVariant(it.sku)
    if (!hit) continue
    const available = avail.get(it.sku) ?? 0
    lines.push({
      sku: it.sku,
      productSlug: hit.product.slug,
      name: hit.product.name,
      options: hit.variant.options,
      unitPrice: hit.variant.price,
      qty: it.qty,
      lineTotal: hit.variant.price * it.qty,
      image: hit.product.image,
      available,
      inStock: available > 0,
      issue:
        available === 0
          ? "Sold out"
          : it.qty > available
            ? `Only ${available} left`
            : null,
    })
  }
  return {
    cartId,
    lines,
    itemCount: lines.reduce((n, l) => n + l.qty, 0),
    subtotal: lines.reduce((n, l) => n + l.lineTotal, 0),
    hasIssues: lines.some((l) => l.issue),
  }
}

export async function cartCount(owner: CartOwner) {
  const cartMatch = ownedCart(owner)
  if (!cartMatch) return 0
  const row = await db
    .select({ qty: sql<number>`coalesce(sum(${cartItems.qty}), 0)` })
    .from(carts)
    .innerJoin(cartItems, eq(cartItems.cartId, carts.id))
    .where(cartMatch)
    .get()
  return row?.qty ?? 0
}

async function assertSku(sku: string) {
  const hit = findVariant(sku)
  if (!hit) throw new ShopError("not_found", `We don't have an item with SKU "${sku}".`)
  return hit
}

export async function addToCart(owner: CartOwner, sku: string, qty = 1) {
  const hit = await assertSku(sku)
  if (!Number.isInteger(qty) || qty < 1)
    throw new ShopError("invalid_request", "Quantity must be at least 1.")
  const cart = await ensureCart(owner)
  const existing = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.sku, sku)))
    .get()
  const total = (existing?.qty ?? 0) + qty
  const available = (await getAvailability([sku])).get(sku) ?? 0
  if (available === 0)
    throw new ShopError("out_of_stock", `${hit.product.name} is sold out in that option.`)
  if (total > available)
    throw new ShopError(
      "out_of_stock",
      `Only ${available} of ${hit.product.name} ${available === 1 ? "is" : "are"} available.`
    )
  if (total > MAX_QTY)
    throw new ShopError("invalid_request", `You can order up to ${MAX_QTY} of one item at a time.`)
  if (existing) {
    await db.update(cartItems).set({ qty: total }).where(eq(cartItems.id, existing.id))
  } else {
    await db.insert(cartItems).values({ id: newId(), cartId: cart.id, sku, qty })
  }
  await touch(cart.id)
  return getCart({ userId: owner.userId, guestCartId: cart.id })
}

/** Set a line's quantity. qty 0 removes it. */
export async function updateCartItem(owner: CartOwner, sku: string, qty: number) {
  const cart = await findCart(owner)
  const item =
    cart &&
    (await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.sku, sku)))
      .get())
  if (!cart || !item) throw new ShopError("not_found", "That item isn't in your cart.")
  if (!Number.isInteger(qty) || qty < 0)
    throw new ShopError("invalid_request", "Quantity must be zero or more.")
  if (qty === 0) return removeFromCart(owner, sku)
  const hit = await assertSku(sku)
  const available = (await getAvailability([sku])).get(sku) ?? 0
  if (qty > available)
    throw new ShopError(
      "out_of_stock",
      available === 0
        ? `${hit.product.name} is sold out in that option.`
        : `Only ${available} of ${hit.product.name} ${available === 1 ? "is" : "are"} available.`
    )
  if (qty > MAX_QTY)
    throw new ShopError("invalid_request", `You can order up to ${MAX_QTY} of one item at a time.`)
  await db.update(cartItems).set({ qty }).where(eq(cartItems.id, item.id))
  await touch(cart.id)
  return getCart(owner)
}

export async function removeFromCart(owner: CartOwner, sku: string) {
  const cart = await findCart(owner)
  if (cart) {
    await db.delete(cartItems).where(and(eq(cartItems.cartId, cart.id), eq(cartItems.sku, sku)))
    await touch(cart.id)
  }
  return getCart(owner)
}

export async function clearCart(owner: CartOwner) {
  const cart = await findCart(owner)
  if (cart) await db.delete(cartItems).where(eq(cartItems.cartId, cart.id))
  return getCart(owner)
}

/** Move a guest cart's lines into the user's cart (quantities add, capped by availability) and delete the guest cart. */
export async function mergeGuestCart(userId: string, guestCartId: string) {
  const guest = await db.select().from(carts).where(eq(carts.id, guestCartId)).get()
  if (!guest || guest.userId) return
  const guestItems = await db.select().from(cartItems).where(eq(cartItems.cartId, guest.id)).all()
  if (guestItems.length) {
    const mine = await ensureCart({ userId })
    const existing = await db.select().from(cartItems).where(eq(cartItems.cartId, mine.id)).all()
    const bySku = new Map(existing.map((i) => [i.sku, i]))
    const avail = await getAvailability(guestItems.map((i) => i.sku))
    for (const g of guestItems) {
      const cur = bySku.get(g.sku)
      const cap = Math.min(MAX_QTY, Math.max(avail.get(g.sku) ?? 0, cur?.qty ?? 0))
      const qty = Math.min((cur?.qty ?? 0) + g.qty, cap)
      if (qty < 1) continue
      if (cur) await db.update(cartItems).set({ qty }).where(eq(cartItems.id, cur.id))
      else await db.insert(cartItems).values({ id: newId(), cartId: mine.id, sku: g.sku, qty })
    }
    await touch(mine.id)
  }
  await db.delete(cartItems).where(eq(cartItems.cartId, guest.id))
  await db.delete(carts).where(inArray(carts.id, [guest.id]))
}
