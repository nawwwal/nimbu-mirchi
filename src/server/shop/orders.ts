import { and, desc, eq, inArray, sql } from "drizzle-orm"
import { db } from "@/db"
import {
  orderItems,
  orders,
  refundRequests,
  stockAdjustments,
  walletTransactions,
  wallets,
} from "@/db/schema"
import { newId, ShopError } from "./errors"
import { refundRazorpayPayment } from "./razorpay"
import { afterEvents, eventInsert } from "./events"
import { ensureWallet } from "./wallet"
import type { Actor, ShippingAddress } from "./types"

export type OrderStatus = "paid" | "processing" | "shipped" | "delivered" | "cancelled" | "refunded"

const MIN = 60_000

/** Orders move forward on their own: paid, processing after 2 min, shipped after 10, delivered after 30. */
function statusByAge(current: string, createdAt: number): string {
  if (!["paid", "processing", "shipped"].includes(current)) return current
  const age = Date.now() - createdAt
  if (age >= 30 * MIN) return "delivered"
  if (age >= 10 * MIN) return "shipped"
  if (age >= 2 * MIN) return "processing"
  return "paid"
}

type OrderRow = typeof orders.$inferSelect

const statusEvent = (row: OrderRow, to: string, now: number) =>
  eventInsert(row.userId, "order.status_changed", row.number, { orderNumber: row.number, from: row.status, status: to, total: row.total }, now)

async function syncStatus(row: OrderRow): Promise<OrderRow> {
  const next = statusByAge(row.status, row.createdAt)
  if (next === row.status) return row
  const now = Date.now()
  // Only the request that wins the transition records it, so each change is one event.
  const moved = await db
    .update(orders)
    .set({ status: next, updatedAt: now })
    .where(and(eq(orders.id, row.id), eq(orders.status, row.status)))
    .returning({ id: orders.id })
  if (moved.length) {
    await statusEvent(row, next, now)
    afterEvents(row.userId)
  }
  return { ...row, status: next, updatedAt: now }
}

/** Bring every in-flight order of an account up to date, so status events exist without anyone opening the order. */
export async function syncAccountOrders(userId: string) {
  const rows = await db
    .select()
    .from(orders)
    .where(and(eq(orders.userId, userId), inArray(orders.status, ["paid", "processing", "shipped"])))
    .all()
  await Promise.all(rows.map(syncStatus))
}

export const SHIPPING_LABELS: Record<string, string> = {
  standard: "Standard delivery",
  express: "Express delivery",
}

const iso = (ms: number) => new Date(ms).toISOString()

function paymentLabel(o: { paidWith: string; cardBrand: string | null; cardLast4: string | null }) {
  if (o.paidWith === "wallet") return "Mirchi wallet"
  if (o.cardBrand?.startsWith("Razorpay")) return `${o.cardBrand} · ${o.cardLast4}`
  return `${o.cardBrand} •••• ${o.cardLast4}`
}

async function orderChildren(ids: string[]) {
  const [items, requests] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, ids)).all(),
    db.select().from(refundRequests).where(inArray(refundRequests.orderId, ids)).all(),
  ])
  return { items, requests }
}

export async function toOrderView(row: OrderRow) {
  const [r, c] = await Promise.all([syncStatus(row), orderChildren([row.id])])
  return orderView(r, c.items, c.requests)
}

type OrderChildren = Awaited<ReturnType<typeof orderChildren>>

function orderView(r: OrderRow, items: OrderChildren["items"], requests: OrderChildren["requests"]) {
  return {
    number: r.number,
    status: r.status as OrderStatus,
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
    items: items.map((i) => ({
      sku: i.sku,
      productSlug: i.productSlug,
      name: i.name,
      options: i.options as Record<string, string>,
      unitPrice: i.unitPrice,
      qty: i.qty,
      lineTotal: i.unitPrice * i.qty,
      image: i.image,
    })),
    itemCount: items.reduce((n, i) => n + i.qty, 0),
    subtotal: r.subtotal,
    shippingMethod: { id: r.shippingMethod, label: SHIPPING_LABELS[r.shippingMethod] ?? r.shippingMethod },
    shippingCost: r.shippingCost,
    tax: r.tax,
    total: r.total,
    paidWith: (r.paidWith === "wallet" ? "wallet" : "razorpay") as "razorpay" | "wallet",
    payment: paymentLabel(r),
    placedVia: r.placedVia as Actor["via"],
    clientName: r.clientName,
    shippingAddress: r.shippingAddress as ShippingAddress,
    refundedTo: r.refundedTo,
    refundRequests: requests.map((q) => ({
      sku: q.sku,
      reason: q.reason,
      status: q.status,
      createdAt: iso(q.createdAt),
    })),
    canCancel: r.status === "paid" || r.status === "processing",
    canRequestRefund: r.status === "shipped" || r.status === "delivered",
    url: `/orders/${r.number}`,
  }
}

export type OrderView = Awaited<ReturnType<typeof toOrderView>>

export async function listOrders(userId: string, opts: { limit?: number; offset?: number } = {}) {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, userId))
    .orderBy(desc(orders.createdAt))
    .limit(Math.min(opts.limit ?? 50, 100))
    .offset(opts.offset ?? 0)
    .all()
  if (!rows.length) return []
  const [synced, c] = await Promise.all([Promise.all(rows.map(syncStatus)), orderChildren(rows.map((r) => r.id))])
  return synced.map((r) =>
    orderView(
      r,
      c.items.filter((i) => i.orderId === r.id),
      c.requests.filter((q) => q.orderId === r.id),
    ),
  )
}

async function ownedOrder(userId: string, number: string) {
  const row = await db
    .select()
    .from(orders)
    .where(and(eq(orders.number, number.toUpperCase()), eq(orders.userId, userId)))
    .get()
  if (!row) throw new ShopError("not_found", `We couldn't find order ${number}.`)
  return syncStatus(row)
}

export async function getOrder(userId: string, number: string) {
  return toOrderView(await ownedOrder(userId, number))
}

/** Cancel an order that hasn't shipped. The money goes back to where it came from. */
export async function cancelOrder(actor: Actor, number: string) {
  const o = await ownedOrder(actor.userId, number)
  if (o.status !== "paid" && o.status !== "processing")
    throw new ShopError(
      "conflict",
      o.status === "cancelled"
        ? "This order has already been cancelled."
        : "This order has already shipped, so it can't be cancelled. You can request a refund once it arrives."
    )
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id)).all()
  const now = Date.now()
  const refundedTo = paymentLabel(o)
  const claimed = await db
    .update(orders)
    .set({ status: "cancelled", refundedTo, updatedAt: now })
    .where(and(eq(orders.id, o.id), eq(orders.status, o.status)))
    .returning({ id: orders.id })
  if (!claimed.length) throw new ShopError("conflict", "This order just changed. Refresh and try again.")
  const razorpayPaymentId = o.cardBrand?.startsWith("Razorpay") ? /pay_[A-Za-z0-9]+/.exec(o.cardLast4 ?? "")?.[0] : undefined
  if (razorpayPaymentId) {
    try {
      await refundRazorpayPayment(razorpayPaymentId, o.total)
    } catch (e) {
      await db.update(orders).set({ status: o.status, refundedTo: o.refundedTo, updatedAt: o.updatedAt }).where(eq(orders.id, o.id))
      throw e
    }
  }
  await statusEvent(o, "cancelled", now)
  afterEvents(o.userId)
  // Put the stock back.
  for (const i of items) {
    await db
      .update(stockAdjustments)
      .set({ sold: sql`max(0, ${stockAdjustments.sold} - ${i.qty})` })
      .where(eq(stockAdjustments.sku, i.sku))
  }
  if (o.paidWith === "wallet") {
    await ensureWallet(o.userId)
    const [w] = await db
      .update(wallets)
      .set({ balance: sql`${wallets.balance} + ${o.total}`, updatedAt: now })
      .where(eq(wallets.userId, o.userId))
      .returning({ balance: wallets.balance })
    await db.insert(walletTransactions).values({
      id: newId(),
      userId: o.userId,
      type: "refund",
      amount: o.total,
      balanceAfter: w!.balance,
      description: `Refund for order ${o.number}`,
      clientId: actor.clientId ?? null,
      clientName: actor.clientName ?? null,
      orderId: o.id,
    })
  }
  return toOrderView({ ...o, status: "cancelled", refundedTo })
}

export async function requestRefund(
  actor: Actor,
  number: string,
  input: { sku: string; reason: string }
) {
  const o = await ownedOrder(actor.userId, number)
  if (o.status !== "shipped" && o.status !== "delivered")
    throw new ShopError(
      "conflict",
      o.status === "paid" || o.status === "processing"
        ? "This order hasn't shipped yet. You can cancel it instead."
        : "A refund can't be requested for this order."
    )
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, o.id)).all()
  if (!items.some((i) => i.sku === input.sku))
    throw new ShopError("not_found", "That item isn't part of this order.")
  const reason = input.reason.trim()
  if (reason.length < 3) throw new ShopError("invalid_request", "Tell us briefly why you'd like a refund.")
  const dup = await db
    .select()
    .from(refundRequests)
    .where(and(eq(refundRequests.orderId, o.id), eq(refundRequests.sku, input.sku)))
    .get()
  if (dup) throw new ShopError("conflict", "A refund has already been requested for this item.")
  await db.insert(refundRequests).values({
    id: newId(),
    orderId: o.id,
    userId: o.userId,
    sku: input.sku,
    reason: reason.slice(0, 1000),
  })
  return toOrderView(o)
}
