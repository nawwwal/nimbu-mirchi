import { and, eq, gte, sql } from "drizzle-orm"
import type { BatchItem } from "drizzle-orm/batch"
import { db } from "@/db"
import {
  cartItems,
  orderItems,
  orders,
  stockAdjustments,
  walletTransactions,
  wallets,
} from "@/db/schema"
import { addAddress, getAddress } from "./account"
import { assertAgentMayPurchase } from "./agents"
import { getCart, type CartOwner } from "./cart"
import { newId, ShopError } from "./errors"
import {
  FREE_SHIPPING_THRESHOLD,
  formatMoney,
  GST_RATE,
  SHIPPING_METHODS,
  shippingCost,
  taxFor,
  type ShippingMethodId,
} from "./money"
import { afterEvents, eventInsert } from "./events"
import { toOrderView, type OrderView } from "./orders"
import { refundRazorpayPayment, verifyRazorpayPayment } from "./razorpay"
import type { CheckoutInput, PaymentInput } from "./schemas"
import { isAgent, type Actor, type ShippingAddress, type Via } from "./types"
import { ensureWallet } from "./wallet"

export async function getQuote(owner: CartOwner, shippingMethod?: ShippingMethodId) {
  const cart = await getCart(owner)
  const options = (Object.keys(SHIPPING_METHODS) as ShippingMethodId[]).map((id) => {
    const cost = shippingCost(id, cart.subtotal)
    const tax = taxFor(cart.subtotal)
    return {
      id,
      label: SHIPPING_METHODS[id].label,
      description: SHIPPING_METHODS[id].description,
      cost,
      tax,
      total: cart.subtotal + cost,
    }
  })
  const selected = shippingMethod ? (options.find((o) => o.id === shippingMethod) ?? null) : null
  return {
    lines: cart.lines,
    itemCount: cart.itemCount,
    subtotal: cart.subtotal,
    hasIssues: cart.hasIssues,
    shippingOptions: options,
    selected,
    freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
    amountToFreeShipping: Math.max(0, FREE_SHIPPING_THRESHOLD - cart.subtotal),
    taxRate: GST_RATE,
  }
}

async function newOrderNumber() {
  for (let i = 0; i < 8; i++) {
    const n = `NM-${10000 + Math.floor(Math.random() * 90000)}`
    const hit = await db.select({ id: orders.id }).from(orders).where(eq(orders.number, n)).get()
    if (!hit) return n
  }
  return `NM-${Date.now().toString().slice(-7)}`
}

export interface OrderLineSnapshot {
  sku: string
  productSlug: string
  name: string
  options: Record<string, string>
  unitPrice: number
  qty: number
  image: string
}

export interface SettleOrderInput {
  /** Who is paying. Agents (non-web actors with a client id) can only pay from the wallet, within their limits. */
  actor: Actor
  lines: OrderLineSnapshot[]
  ship: ShippingAddress
  saveAddress?: boolean
  shippingMethod: ShippingMethodId
  subtotal: number
  shipCost: number
  tax: number
  total: number
  payment: PaymentInput
  /** How the order is recorded: channel and agent name, plus the payment link it came from. */
  record: { placedVia: Via; clientId: string | null; clientName: string | null; paymentLinkId?: string | null }
  /** Wallet history line. Defaults to "Order NM-12345". */
  walletDescription?: (number: string) => string
  /** The cart to empty once the order is placed (checkout). */
  clearCartId?: string | null
  /** Runs after payment is taken and before anything is written; throw to abort (the money is returned). */
  beforeCommit?: () => Promise<void>
  /** Extra statements for the same batch as the order, for example marking a payment link as paid. */
  extra?: (o: { orderId: string; number: string; now: number; paidWith: "razorpay" | "wallet" }) => BatchItem<"sqlite">[]
}

const walletDelay = () => new Promise<void>((resolve) => setTimeout(resolve, 3000 + Math.floor(Math.random() * 1000)))

export const PAYMENT_LINK_HINT =
  " You can ask the account owner to pay instead: create a payment link with create_payment_link."

/**
 * The one place an order is paid for and recorded. Checkout (the actor's own bag) and payment links
 * (a snapshot an agent asked the owner to pay) both come through here.
 */
export async function settleOrder(input: SettleOrderInput): Promise<OrderView> {
  const { actor, lines, ship, total } = input
  const agent = isAgent(actor)

  // Payment.
  let card: { brand: string; last4: string } | null = null
  let razorpayPaymentId: string | null = null
  let balanceAfter = 0
  const payWallet = input.payment.type === "wallet"
  if (input.payment.type === "wallet") {
    if (agent) await assertAgentMayPurchase(actor, total)
    await walletDelay()
    const w = await ensureWallet(actor.userId)
    const debited = await db
      .update(wallets)
      .set({ balance: sql`${wallets.balance} - ${total}`, updatedAt: Date.now() })
      .where(and(eq(wallets.userId, actor.userId), gte(wallets.balance, total)))
      .returning({ balance: wallets.balance })
    if (!debited.length)
      throw new ShopError(
        "insufficient_funds",
        `Your wallet balance (${formatMoney(w.balance)}) isn't enough for this order (${formatMoney(total)}). Add funds to your wallet or pay online.` +
          (agent ? PAYMENT_LINK_HINT : "")
      )
    balanceAfter = debited[0]!.balance
  } else {
    const paid = await verifyRazorpayPayment(input.payment.razorpay, total, { userId: actor.userId, purpose: "order" })
    card = { brand: paid.brand, last4: paid.reference }
    razorpayPaymentId = paid.paymentId
  }

  // Record everything in one batch. If it fails after a wallet debit, give the money back.
  const orderId = newId()
  const number = await newOrderNumber()
  const now = Date.now()
  const paidWith = payWallet ? "wallet" : "razorpay"
  try {
    await input.beforeCommit?.()
    // Only remember a new address once payment has gone through.
    if (input.saveAddress) await addAddress(actor.userId, ship)
    await db.batch([
      db.insert(orders).values({
        id: orderId,
        number,
        userId: actor.userId,
        status: "paid",
        subtotal: input.subtotal,
        shippingMethod: input.shippingMethod,
        shippingCost: input.shipCost,
        tax: input.tax,
        total,
        paidWith,
        cardBrand: card?.brand ?? null,
        cardLast4: card?.last4 ?? null,
        placedVia: input.record.placedVia,
        clientId: input.record.clientId,
        clientName: input.record.clientName,
        paymentLinkId: input.record.paymentLinkId ?? null,
        shippingAddress: ship,
        createdAt: now,
        updatedAt: now,
      }),
      db.insert(orderItems).values(
        lines.map((l) => ({
          id: newId(),
          orderId,
          sku: l.sku,
          productSlug: l.productSlug,
          name: l.name,
          options: l.options,
          unitPrice: l.unitPrice,
          qty: l.qty,
          image: l.image,
        }))
      ),
      ...lines.map((l) =>
        db
          .insert(stockAdjustments)
          .values({ sku: l.sku, sold: l.qty })
          .onConflictDoUpdate({
            target: stockAdjustments.sku,
            set: { sold: sql`${stockAdjustments.sold} + ${l.qty}` },
          })
      ),
      ...(input.clearCartId ? [db.delete(cartItems).where(eq(cartItems.cartId, input.clearCartId))] : []),
      ...(payWallet
        ? [
            db.insert(walletTransactions).values({
              id: newId(),
              userId: actor.userId,
              type: "purchase",
              amount: -total,
              balanceAfter,
              description: input.walletDescription?.(number) ?? `Order ${number}`,
              clientId: actor.clientId ?? null,
              clientName: actor.clientName ?? null,
              orderId,
              createdAt: now,
            }),
          ]
        : []),
      eventInsert(
        actor.userId,
        "order.created",
        number,
        { orderNumber: number, status: "paid", total, currency: "INR", paymentLinkId: input.record.paymentLinkId ?? null },
        now
      ),
      ...(input.extra?.({ orderId, number, now, paidWith }) ?? []),
    ])
  } catch (err) {
    if (payWallet)
      await db
        .update(wallets)
        .set({ balance: sql`${wallets.balance} + ${total}` })
        .where(eq(wallets.userId, actor.userId))
    if (razorpayPaymentId) await refundRazorpayPayment(razorpayPaymentId, total)
    throw err
  }

  afterEvents(actor.userId)
  const row = (await db.select().from(orders).where(eq(orders.id, orderId)).get())!
  return toOrderView(row)
}

/** A saved or new delivery address as the snapshot stored on an order or payment link. */
export async function resolveShippingAddress(userId: string, address: CheckoutInput["address"]) {
  let ship: ShippingAddress
  if ("addressId" in address) {
    const a = await getAddress(userId, address.addressId)
    const { id: _id, isDefault: _d, ...rest } = a
    ship = rest
  } else {
    const a = address.address
    ship = { ...a, line2: a.line2 ?? null, phone: a.phone ?? null }
  }
  return { ship, saveAddress: !("addressId" in address) && !!address.save }
}

/** Shipping, included GST and total for a bag subtotal. */
export function priceBag(subtotal: number, method: ShippingMethodId) {
  const shipCost = shippingCost(method, subtotal)
  const tax = taxFor(subtotal)
  return { subtotal, shipCost, tax, total: subtotal + shipCost }
}

/** Place an order from the actor's cart. The single entry point for every channel (web, API, MCP, WebMCP). */
export async function checkout(actor: Actor, input: CheckoutInput): Promise<OrderView> {
  const agent = isAgent(actor)
  if (actor.scopes && !actor.scopes.includes("purchase"))
    throw new ShopError("forbidden", "This API key can only read. Create a key with purchase access to place orders.")
  if (agent && input.payment.type !== "wallet")
    throw new ShopError("invalid_request", 'Agents pay from the account wallet. Set payment to { "type": "wallet" }.')

  const cart = await getCart({ userId: actor.userId })
  if (!cart.lines.length) throw new ShopError("invalid_request", "Your cart is empty.")
  if (cart.hasIssues) {
    const bad = cart.lines.filter((l) => l.issue).map((l) => `${l.name} (${l.issue})`)
    throw new ShopError("out_of_stock", `Some items aren't available in the quantity you chose: ${bad.join(", ")}.`)
  }

  const { ship, saveAddress } = await resolveShippingAddress(actor.userId, input.address)

  try {
    return await settleOrder({
      actor,
      lines: cart.lines,
      ship,
      saveAddress,
      shippingMethod: input.shippingMethod,
      ...priceBag(cart.subtotal, input.shippingMethod),
      payment: input.payment,
      record: { placedVia: actor.via, clientId: actor.clientId ?? null, clientName: actor.clientName ?? null },
      clearCartId: cart.cartId,
    })
  } catch (err) {
    // Agents that hit their spending limit can hand the purchase to the account owner.
    if (agent && err instanceof ShopError && err.code === "limit_exceeded")
      throw new ShopError("limit_exceeded", err.message + PAYMENT_LINK_HINT)
    throw err
  }
}
