import { and, desc, eq, inArray, lte, sql } from "drizzle-orm"
import { waitUntil } from "cloudflare:workers"
import { db } from "@/db"
import { cartItems, carts, paymentLinks } from "@/db/schema"
import { getCart } from "./cart"
import { getAvailability } from "./catalog"
import { priceBag, resolveShippingAddress, settleOrder, type OrderLineSnapshot } from "./checkout"
import { randomAlnum } from "./crypto"
import { ShopError } from "./errors"
import { afterEvents, eventInsert, type ShopEventType } from "./events"
import { SHIPPING_METHODS, formatMoney, type ShippingMethodId } from "./money"
import { syncAccountOrders, type OrderView } from "./orders"
import type { CheckoutInput, PaymentInput } from "./schemas"
import { isAgent, type Actor, type ShippingAddress, type Via } from "./types"
import { checkCallbackUrl, generateWebhookSecret, parseWebhookSecret } from "./webhook-core"

/**
 * Payment links: an agent snapshots its bag, delivery address and shipping method and asks the
 * account owner to pay. The owner opens /pay/<id>, signed in as that account, and pays through Razorpay
 * or the wallet (the agent's spending limits do not apply: a person is paying), or declines.
 * Links stay open for 30 minutes. Every change is an event (payment_link.*), which drives
 * `wait_for_payment`, MCP Tasks, MCP Events and the REST `callback_url`.
 */

export const PAYMENT_LINK_TTL_MS = 30 * 60_000
const MAX_OPEN_LINKS = 10

export type PaymentLinkStatus = "open" | "paid" | "declined" | "cancelled" | "expired"
type LinkRow = typeof paymentLinks.$inferSelect

const iso = (ms: number | null) => (ms == null ? null : new Date(ms).toISOString())

export function toPaymentLinkView(r: LinkRow) {
  const lines = r.lines as OrderLineSnapshot[]
  return {
    id: r.id,
    status: r.status as PaymentLinkStatus,
    /** Path of the page the account owner pays on. Prefix with the site origin to share it. */
    url: `/pay/${r.id}`,
    createdAt: iso(r.createdAt)!,
    expiresAt: iso(r.expiresAt)!,
    resolvedAt: iso(r.resolvedAt),
    createdVia: r.createdVia as Via,
    agent: r.clientName,
    note: r.note,
    lines: lines.map((l) => ({ ...l, lineTotal: l.unitPrice * l.qty })),
    itemCount: lines.reduce((n, l) => n + l.qty, 0),
    subtotal: r.subtotal,
    shippingMethod: { id: r.shippingMethod, label: SHIPPING_METHODS[r.shippingMethod as ShippingMethodId]?.label ?? r.shippingMethod },
    shippingCost: r.shippingCost,
    tax: r.tax,
    total: r.total,
    currency: "INR" as const,
    shippingAddress: r.shippingAddress as ShippingAddress,
    orderNumber: r.orderNumber,
    orderUrl: r.orderNumber ? `/orders/${r.orderNumber}` : null,
    hasCallback: !!r.callbackUrl,
  }
}

export type PaymentLinkView = ReturnType<typeof toPaymentLinkView>

/** Minimal event payload (ids, status, amounts). */
const eventData = (r: Pick<LinkRow, "id" | "total" | "clientName">, status: PaymentLinkStatus, orderNumber: string | null = null) => ({
  paymentLinkId: r.id,
  status,
  total: r.total,
  currency: "INR",
  orderNumber,
  agent: r.clientName,
})

/** After a link left `open`: deliver events and the REST callback in the background. */
function resolved(r: LinkRow, status: Exclude<PaymentLinkStatus, "open">, orderNumber: string | null = null) {
  afterEvents(r.userId)
  if (!r.callbackUrl) return
  const job = import("./webhooks")
    .then((m) => m.sendPaymentLinkCallback(r.id, `payment_link.${status}` as ShopEventType, eventData(r, status, orderNumber)))
    .catch((err) => console.error("[payment-links] callback failed", err))
  try {
    waitUntil(job)
  } catch {
    /* outside a request */
  }
}

/** Move a link from open to a final status. Only the first caller wins; returns the row as it now is. */
async function transition(r: LinkRow, status: Exclude<PaymentLinkStatus, "open" | "paid">): Promise<LinkRow> {
  const now = Date.now()
  const moved = await db
    .update(paymentLinks)
    .set({ status, resolvedAt: now, updatedAt: now })
    .where(and(eq(paymentLinks.id, r.id), eq(paymentLinks.status, "open")))
    .returning()
  if (!moved.length) return (await db.select().from(paymentLinks).where(eq(paymentLinks.id, r.id)).get())!
  await eventInsert(r.userId, `payment_link.${status}`, r.id, eventData(r, status), now)
  resolved(moved[0]!, status)
  return moved[0]!
}

/** Lazy expiry: an open link past its time becomes `expired` the first time anyone looks at it. */
async function fresh(r: LinkRow): Promise<LinkRow> {
  if (r.status === "open" && r.expiresAt <= Date.now()) return transition(r, "expired")
  return r
}

async function ownedRow(userId: string, id: string) {
  const r = await db.select().from(paymentLinks).where(and(eq(paymentLinks.id, id), eq(paymentLinks.userId, userId))).get()
  if (!r) throw new ShopError("not_found", "We couldn't find that payment link.")
  return fresh(r)
}

/** Expire stale links and advance order statuses so their events exist. Run before serving events. */
export async function syncAccount(userId: string) {
  const [stale] = await Promise.all([
    db
      .select()
      .from(paymentLinks)
      .where(and(eq(paymentLinks.userId, userId), eq(paymentLinks.status, "open"), lte(paymentLinks.expiresAt, Date.now())))
      .all(),
    syncAccountOrders(userId),
  ])
  await Promise.all(stale.map((r) => transition(r, "expired")))
  return stale.length > 0
}

/* ------------------------------ Creating ------------------------------ */

export interface CreatePaymentLinkInput {
  address: { addressId: string } | { address: Extract<CheckoutInput["address"], { address: unknown }>["address"] }
  shippingMethod: ShippingMethodId
  note?: string | null
  /** REST only: where to POST a signed webhook when the link is resolved. */
  callbackUrl?: string | null
  /** Standard Webhooks secret for the callback (`whsec_...`); generated when omitted. */
  callbackSecret?: string | null
  /** MCP Tasks: create the link as a task with this id. */
  taskId?: string
}

export const newTaskId = () => `task_${randomAlnum(32)}`

/** Snapshot the actor's bag into an open payment link. */
export async function createPaymentLink(actor: Actor, input: CreatePaymentLinkInput) {
  if (actor.scopes && !actor.scopes.includes("purchase"))
    throw new ShopError("forbidden", "This API key can only read. Create a key with purchase access to ask for payment.")

  let callbackSecret: string | null = null
  if (input.callbackUrl) {
    const check = checkCallbackUrl(input.callbackUrl)
    if (!check.ok)
      throw new ShopError(
        "invalid_request",
        check.reason === "https_required" ? "callback_url must use https://." : check.reason === "host_not_allowed" ? "callback_url must point at a publicly reachable host." : "callback_url is not a valid URL."
      )
    if (input.callbackSecret && !parseWebhookSecret(input.callbackSecret))
      throw new ShopError("invalid_request", "callback_secret must be whsec_ followed by base64 of 24 to 64 random bytes.")
    callbackSecret = input.callbackSecret ?? generateWebhookSecret()
  }

  const cart = await getCart({ userId: actor.userId })
  if (!cart.lines.length) throw new ShopError("invalid_request", "The bag is empty. Add items before asking for payment.")
  if (cart.hasIssues) {
    const bad = cart.lines.filter((l) => l.issue).map((l) => `${l.name} (${l.issue})`)
    throw new ShopError("out_of_stock", `Some items aren't available in the quantity you chose: ${bad.join(", ")}.`)
  }
  const { ship } = await resolveShippingAddress(actor.userId, "addressId" in input.address ? input.address : { address: input.address.address })

  const open = await db
    .select({ id: paymentLinks.id })
    .from(paymentLinks)
    .where(and(eq(paymentLinks.userId, actor.userId), eq(paymentLinks.status, "open")))
    .all()
  if (open.length >= MAX_OPEN_LINKS)
    throw new ShopError("conflict", `There are already ${MAX_OPEN_LINKS} payment requests waiting for the account owner. Cancel one first.`)

  const price = priceBag(cart.subtotal, input.shippingMethod)
  const now = Date.now()
  const id = `pl_${randomAlnum(24)}`
  const lines: OrderLineSnapshot[] = cart.lines.map((l) => ({
    sku: l.sku,
    productSlug: l.productSlug,
    name: l.name,
    options: l.options,
    unitPrice: l.unitPrice,
    qty: l.qty,
    image: l.image,
  }))
  const row = {
    id,
    userId: actor.userId,
    createdVia: actor.via,
    clientId: actor.clientId ?? null,
    clientName: actor.clientName ?? null,
    status: "open",
    lines,
    shippingAddress: ship,
    shippingMethod: input.shippingMethod,
    subtotal: price.subtotal,
    shippingCost: price.shipCost,
    tax: price.tax,
    total: price.total,
    note: input.note?.trim().slice(0, 500) || null,
    expiresAt: now + PAYMENT_LINK_TTL_MS,
    taskId: input.taskId ?? null,
    callbackUrl: input.callbackUrl ?? null,
    callbackSecret,
    createdAt: now,
    updatedAt: now,
  }
  await db.batch([db.insert(paymentLinks).values(row), eventInsert(actor.userId, "payment_link.created", id, eventData(row, "open"), now)])
  afterEvents(actor.userId)
  const created = (await db.select().from(paymentLinks).where(eq(paymentLinks.id, id)).get())!
  return { link: toPaymentLinkView(created), callbackSecret, row: created }
}

/* ------------------------------ Reading ------------------------------ */

export async function getPaymentLink(userId: string, id: string) {
  return toPaymentLinkView(await ownedRow(userId, id))
}

/** For the MCP Tasks layer: the link behind a task id, scoped to the account. */
export async function getPaymentLinkByTask(userId: string, taskId: string) {
  const r = await db.select().from(paymentLinks).where(and(eq(paymentLinks.taskId, taskId), eq(paymentLinks.userId, userId))).get()
  return r ? fresh(r) : null
}

export async function listPaymentLinks(userId: string, opts: { status?: PaymentLinkStatus[]; limit?: number } = {}) {
  const read = () =>
    db
      .select()
      .from(paymentLinks)
      .where(and(eq(paymentLinks.userId, userId), opts.status?.length ? inArray(paymentLinks.status, opts.status) : undefined))
      .orderBy(desc(paymentLinks.createdAt))
      .limit(Math.min(opts.limit ?? 20, 100))
      .all()
  const [expired, rows] = await Promise.all([syncAccount(userId), read()])
  return (expired ? await read() : rows).map(toPaymentLinkView)
}

/**
 * Long-poll: hold the request until the link leaves `open` or `timeoutMs` passes (checked every
 * second), then return it as it is. Capped at 30 seconds so it fits every client's request timeout.
 */
export async function waitForPayment(userId: string, id: string, timeoutMs = 25_000, signal?: AbortSignal) {
  const deadline = Date.now() + Math.min(Math.max(timeoutMs, 0), 30_000)
  let r = await ownedRow(userId, id)
  while (r.status === "open" && Date.now() < deadline && !signal?.aborted) {
    const wait = Math.min(1000, deadline - Date.now(), Math.max(0, r.expiresAt - Date.now()) + 50)
    await new Promise((res) => setTimeout(res, wait))
    r = await ownedRow(userId, id)
  }
  return { link: toPaymentLinkView(r), timedOut: r.status === "open" }
}

/* ------------------------------ Resolving ------------------------------ */

const STATUS_WORDS: Record<PaymentLinkStatus, string> = {
  open: "still open",
  paid: "already been paid",
  declined: "been declined",
  cancelled: "been cancelled",
  expired: "expired",
}

function assertOpen(r: LinkRow) {
  if (r.status !== "open") throw new ShopError("conflict", `This payment link has ${STATUS_WORDS[r.status as PaymentLinkStatus]}.`)
}

/** The agent that created a link (or the owner) withdraws it. */
export async function cancelPaymentLink(actor: Actor, id: string) {
  const r = await ownedRow(actor.userId, id)
  if (isAgent(actor) && r.clientId !== actor.clientId) throw new ShopError("forbidden", "Only the agent that created this payment link can cancel it.")
  assertOpen(r)
  const next = await transition(r, "cancelled")
  if (next.status !== "cancelled") assertOpen(next)
  return toPaymentLinkView(next)
}

/** The account owner turns the request down. */
export async function declinePaymentLink(userId: string, id: string) {
  const r = await ownedRow(userId, id)
  assertOpen(r)
  const next = await transition(r, "declined")
  if (next.status !== "declined") assertOpen(next)
  return toPaymentLinkView(next)
}

/**
 * The account owner pays. Runs through the same settlement as checkout (Razorpay verification, wallet
 * debit, stock, order record) as the owner, so agent limits don't apply. The order is labelled with
 * the agent that asked, and the paid items are taken out of the bag.
 */
export async function payPaymentLink(userId: string, id: string, payment: PaymentInput): Promise<{ link: PaymentLinkView; order: OrderView }> {
  const r = await ownedRow(userId, id)
  assertOpen(r)
  const lines = r.lines as OrderLineSnapshot[]
  const avail = await getAvailability(lines.map((l) => l.sku))
  const short = lines.filter((l) => (avail.get(l.sku) ?? 0) < l.qty)
  if (short.length) throw new ShopError("out_of_stock", `Some items are no longer available in this quantity: ${short.map((l) => l.name).join(", ")}.`)

  const cart = await db.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).get()

  const order = await settleOrder({
    actor: { userId, via: "web" },
    lines,
    ship: r.shippingAddress as ShippingAddress,
    shippingMethod: r.shippingMethod as ShippingMethodId,
    subtotal: r.subtotal,
    shipCost: r.shippingCost,
    tax: r.tax,
    total: r.total,
    payment,
    record: { placedVia: r.createdVia as Via, clientId: r.clientId, clientName: r.clientName, paymentLinkId: r.id },
    walletDescription: (n) => `Order ${n}${r.clientName ? ` requested by ${r.clientName}` : ""}`,
    // Payment takes a few seconds; the agent may have cancelled, or the link expired, meanwhile.
    beforeCommit: async () => {
      const now = await db.select().from(paymentLinks).where(eq(paymentLinks.id, id)).get()
      if (!now || now.status !== "open" || now.expiresAt <= Date.now())
        throw new ShopError("conflict", `This payment link has ${STATUS_WORDS[(now?.status === "open" ? "expired" : now?.status) as PaymentLinkStatus] ?? "changed"}. You have not been charged.`)
    },
    extra: ({ orderId, number, now }) => [
      db
        .update(paymentLinks)
        .set({ status: "paid", orderId, orderNumber: number, resolvedAt: now, updatedAt: now })
        .where(and(eq(paymentLinks.id, id), eq(paymentLinks.status, "open"))),
      eventInsert(userId, "payment_link.paid", id, eventData(r, "paid", number), now),
      ...(cart
        ? [
            ...lines.map((l) =>
              db
                .update(cartItems)
                .set({ qty: sql`${cartItems.qty} - ${l.qty}` })
                .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.sku, l.sku)))
            ),
            db.delete(cartItems).where(and(eq(cartItems.cartId, cart.id), lte(cartItems.qty, 0))),
          ]
        : []),
    ],
  })
  const paid = (await db.select().from(paymentLinks).where(eq(paymentLinks.id, id)).get())!
  resolved(paid, "paid", order.number)
  return { link: toPaymentLinkView(paid), order }
}

/** Summary sentence for agents. */
export function paymentLinkSummary(l: PaymentLinkView, origin = "") {
  const where = `${origin}${l.url}`
  switch (l.status) {
    case "open":
      return `Waiting for the account owner to pay ${formatMoney(l.total)} at ${where}. The link expires ${l.expiresAt}.`
    case "paid":
      return `The account owner paid ${formatMoney(l.total)}. Order ${l.orderNumber} has been placed.`
    case "declined":
      return `The account owner declined to pay ${formatMoney(l.total)}. Nothing was charged.`
    case "cancelled":
      return `This payment link was cancelled. Nothing was charged.`
    case "expired":
      return `This payment link expired unpaid. Nothing was charged. Create a new one if the account owner still wants the items.`
  }
}

/** Whether a link id exists at all (for telling "not yours" apart from "no such link" on the pay page). */
export async function paymentLinkExists(id: string) {
  return !!(await db.select({ id: paymentLinks.id }).from(paymentLinks).where(eq(paymentLinks.id, id)).get())
}
