/**
 * The single list of agent tools: spec (from tool-specs.ts) + handler(actor, input).
 * SERVER-ONLY. MCP (/mcp, /mcp/public) and any other server-side agent door reads this list.
 */
import type { z } from "zod"
import {
  addToCart,
  cancelOrder,
  cancelPaymentLink,
  createPaymentLink,
  getPaymentLink,
  newTaskId,
  paymentLinkSummary,
  waitForPayment,
  checkout,
  formatMoney,
  getCart,
  getOrder,
  getProductDetail,
  getQuote,
  getWallet,
  listAddresses,
  listAgents,
  listCategories,
  listOrders,
  listProducts,
  removeFromCart,
  requestRefund,
  updateCartItem,
  FREE_SHIPPING_THRESHOLD,
  SHIPPING_METHODS,
  ShopError,
  GST_RATE,
  STANDARD_SHIPPING,
  EXPRESS_SHIPPING,
  type Actor,
  type CartView,
  type OrderView,
  type PaymentLinkView,
} from "@/server/shop"
import { taskFromLink } from "./tasks"
import * as specs from "./tool-specs"
import type { ToolSpec } from "./tool-specs"

export interface ToolResult {
  /** Concise, human-readable summary. */
  text: string
  /** Structured JSON for programmatic use. Always an object. */
  data: Record<string, unknown>
  /** MCP Tasks: when set, the call is answered with this CreateTaskResult instead of a CallToolResult. */
  task?: Record<string, unknown>
}

export interface ToolContext {
  /** Site origin, for absolute URLs in results. */
  origin: string
  /** The client declared the MCP Tasks extension on this request, so a task may be returned. */
  tasks: boolean
  signal?: AbortSignal
}

export interface ToolDef<S extends z.ZodObject = z.ZodObject> {
  spec: ToolSpec<S>
  handler: (actor: Actor | null, input: z.infer<S>, ctx: ToolContext) => Promise<ToolResult>
}

function def<S extends z.ZodObject>(spec: ToolSpec<S>, handler: ToolDef<S>["handler"]): ToolDef<S> {
  return { spec, handler }
}

function needUser(actor: Actor | null): Actor {
  if (!actor) throw new ShopError("unauthorized", "Sign in to use this tool.")
  return actor
}

const $ = formatMoney

/**
 * A site path as an absolute URL. Clients render images and links outside this site
 * (a chat app, a terminal), where a bare "/images/…" path points nowhere.
 */
export const absolute = (origin: string, path: string) => (path && path.startsWith("/") && origin ? `${origin}${path}` : path)

/** A line item as agents get it: the image as an absolute imageUrl. */
const withImage = <T extends { image: string }>({ image, ...rest }: T, origin: string) => ({
  ...rest,
  imageUrl: absolute(origin, image),
})
const opts = (o: Record<string, string>) => Object.values(o).join(" / ")

function cartText(cart: CartView) {
  if (!cart.lines.length) return "Your bag is empty."
  const lines = cart.lines.map(
    (l) =>
      `- ${l.qty} x ${l.name}${Object.keys(l.options).length ? ` (${opts(l.options)})` : ""} [${l.sku}] ${$(l.unitPrice)} each = ${$(l.lineTotal)}${l.issue ? ` !! ${l.issue}` : ""}`
  )
  return `Bag (${cart.itemCount} item${cart.itemCount === 1 ? "" : "s"}):\n${lines.join("\n")}\nSubtotal: ${$(cart.subtotal)}${cart.hasIssues ? "\nSome lines need attention before checkout." : ""}`
}

const cartData = (cart: CartView, origin: string) => ({
  lines: cart.lines.map((l) => withImage(l, origin)),
  itemCount: cart.itemCount,
  subtotal: cart.subtotal,
  hasIssues: cart.hasIssues,
})

export function orderText(o: OrderView) {
  const a = o.shippingAddress
  const items = o.items.map((i) => `- ${i.qty} x ${i.name}${Object.keys(i.options).length ? ` (${opts(i.options)})` : ""} [${i.sku}] ${$(i.lineTotal)}`)
  return [
    `Order ${o.number} is ${o.status}. Placed ${o.createdAt.slice(0, 10)}${o.placedVia !== "web" && o.clientName ? ` via ${o.clientName}` : ""}.`,
    ...items,
    `Subtotal ${$(o.subtotal)}, ${o.shippingMethod.label} ${o.shippingCost ? $(o.shippingCost) : "free"}, tax ${$(o.tax)}. Total ${$(o.total)} paid with ${o.payment}.`,
    `Ships to ${a.fullName}, ${a.line1}${a.line2 ? `, ${a.line2}` : ""}, ${a.city}, ${a.region} ${a.postalCode}, ${a.country}.`,
    o.canCancel ? "This order can still be cancelled." : o.canRequestRefund ? "A refund can be requested for items in this order." : "",
    o.refundedTo ? `Refunded to: ${o.refundedTo}.` : "",
  ]
    .filter(Boolean)
    .join("\n")
}

export const orderData = ({ items, ...o }: OrderView, origin: string) => ({
  ...o,
  url: absolute(origin, o.url),
  items: items.map((i) => withImage(i, origin)),
})

export function paymentLinkText(l: PaymentLinkView, origin: string) {
  const items = l.lines.map((i) => `- ${i.qty} x ${i.name}${Object.keys(i.options).length ? ` (${opts(i.options)})` : ""} [${i.sku}] ${$(i.lineTotal)}`)
  return [
    `Payment link ${l.id}: ${l.status}.`,
    paymentLinkSummary(l, origin),
    ...items,
    `Subtotal ${$(l.subtotal)}, ${l.shippingMethod.label} ${l.shippingCost ? $(l.shippingCost) : "free"}, tax ${$(l.tax)}. Total ${$(l.total)}.`,
  ].join("\n")
}

export const paymentLinkData = (l: PaymentLinkView, origin: string) => ({
  ...l,
  url: `${origin}${l.url}`,
  orderUrl: l.orderUrl ? `${origin}${l.orderUrl}` : null,
  lines: l.lines.map((i) => withImage(i, origin)),
})

export const tools = [
  def(specs.searchProducts, async (_a, i, ctx) => {
    const r = await listProducts({
      q: i.query,
      category: i.category,
      sort: i.sort,
      maxPrice: i.max_price_paise,
      inStock: i.in_stock_only,
      limit: i.limit ?? 12,
      offset: i.offset,
    })
    const from = r.items.length ? (i.offset ?? 0) + 1 : 0
    const header = `${r.total} product${r.total === 1 ? "" : "s"} found${r.items.length ? ` (showing ${from}-${from + r.items.length - 1})` : ""}.`
    const rows = r.items.map(
      (p) =>
        `- ${p.name} (slug: ${p.slug}) from ${$(p.price)}${p.compareAtPrice ? ` (was ${$(p.compareAtPrice)})` : ""} · ${p.category} · ${p.rating.toFixed(1)}/5 (${p.reviewCount}) · ${p.inStock ? "in stock" : "sold out"} — ${p.tagline}\n  Image: ${absolute(ctx.origin, p.image)} · Page: ${absolute(ctx.origin, p.url)}`
    )
    return {
      text: [header, ...rows].join("\n"),
      data: {
        total: r.total,
        items: r.items.map((p) => ({ ...withImage(p, ctx.origin), url: absolute(ctx.origin, p.url) })),
      },
    }
  }),

  def(specs.getProduct, async (_a, i, ctx) => {
    const p = await getProductDetail(i.slug)
    const variants = p.variants.map(
      (v) => `- [${v.sku}] ${opts(v.options) || "Standard"} · ${$(v.price)} · ${v.inStock ? `${v.available} available` : "sold out"}`
    )
    const reviews = p.reviews
      .slice(0, 3)
      .map((r) => `- ${r.rating}/5 "${r.title}" — ${r.author}: ${r.body}`)
    return {
      text: [
        `${p.name} — ${p.tagline}`,
        `Category: ${p.category} · from ${$(p.price)}${p.compareAtPrice ? ` (was ${$(p.compareAtPrice)})` : ""} · ${p.rating.toFixed(1)}/5 from ${p.reviewCount} reviews`,
        "",
        p.description,
        "",
        "Details:",
        ...p.details.map((d) => `- ${d}`),
        "",
        `Care: ${p.care}`,
        "",
        "Variants:",
        ...variants,
        ...(reviews.length ? ["", "Recent reviews:", ...reviews] : []),
        "",
        `Image: ${absolute(ctx.origin, p.image)}`,
        `Page: ${absolute(ctx.origin, p.url)}`,
      ].join("\n"),
      data: { ...withImage(p, ctx.origin), url: absolute(ctx.origin, p.url) },
    }
  }),

  def(specs.listCategories, async (_a, _i, ctx) => {
    const cats = listCategories()
    return {
      text: cats.map((c) => `- ${c.name} (${c.slug}, ${c.productCount} products): ${c.blurb}`).join("\n"),
      data: { categories: cats.map((c) => withImage(c, ctx.origin)) },
    }
  }),

  def(specs.getShippingInfo, async () => {
    const info = {
      shipping: Object.values(SHIPPING_METHODS).map((m) => ({
        id: m.id,
        label: m.label,
        description: m.description,
        price: m.id === "express" ? EXPRESS_SHIPPING : STANDARD_SHIPPING,
        freeOver: m.id === "standard" ? FREE_SHIPPING_THRESHOLD : null,
      })),
      gstRate: GST_RATE,
      pricesIncludeGst: true,
      currency: "INR",
      payment:
        "Orders placed by an agent are paid from the account's Mirchi wallet. The owner tops the wallet up through Razorpay on the website and can set per-order and monthly spending limits for each connected agent.",
      returns:
        "30 days from delivery for unused items in saleable condition. Damaged or faulty items are replaced or refunded in full. Orders that have not shipped can be cancelled.",
    }
    return {
      text: [
        ...info.shipping.map(
          (s) => `${s.label}: ${$(s.price)}${s.freeOver ? ` (free on orders of ${$(s.freeOver)} or more)` : ""}. ${s.description}`
        ),
        `All prices are in Indian rupees and include GST.`,
        info.payment,
        `Returns: ${info.returns}`,
      ].join("\n"),
      data: info,
    }
  }),

  def(specs.whoami, async (a) => {
    const actor = needUser(a)
    const [agents, wallet] = await Promise.all([listAgents(actor.userId), getWallet(actor.userId, 1)])
    const me = agents.find((x) => x.clientId === actor.clientId)
    const lim = (v: number | null | undefined) => (v == null ? "no limit" : $(v))
    return {
      text: `Connected as ${actor.clientName ?? "an agent"}. Wallet balance ${$(wallet.balance)}. Per-order limit: ${lim(me?.perOrderLimit)}. Monthly limit: ${lim(me?.monthlyLimit)}${me ? ` (${$(me.spentThisMonth)} spent this month)` : ""}.`,
      data: {
        agent: actor.clientName ?? null,
        clientId: actor.clientId ?? null,
        walletBalance: wallet.balance,
        perOrderLimit: me?.perOrderLimit ?? null,
        monthlyLimit: me?.monthlyLimit ?? null,
        spentThisMonth: me?.spentThisMonth ?? 0,
        enabled: me?.enabled ?? true,
      },
    }
  }),

  def(specs.viewCart, async (a, _i, ctx) => {
    const cart = await getCart({ userId: needUser(a).userId })
    return { text: cartText(cart), data: cartData(cart, ctx.origin) }
  }),

  def(specs.addToCart, async (a, i, ctx) => {
    const cart = await addToCart({ userId: needUser(a).userId }, i.sku, i.quantity)
    return { text: `Added to your bag.\n${cartText(cart)}`, data: cartData(cart, ctx.origin) }
  }),

  def(specs.updateCartItem, async (a, i, ctx) => {
    const cart = await updateCartItem({ userId: needUser(a).userId }, i.sku, i.quantity)
    return { text: `${i.quantity === 0 ? "Removed from" : "Updated"} your bag.\n${cartText(cart)}`, data: cartData(cart, ctx.origin) }
  }),

  def(specs.removeFromCart, async (a, i, ctx) => {
    const cart = await removeFromCart({ userId: needUser(a).userId }, i.sku)
    return { text: `Removed from your bag.\n${cartText(cart)}`, data: cartData(cart, ctx.origin) }
  }),

  def(specs.getCheckoutQuote, async (a, i) => {
    const q = await getQuote({ userId: needUser(a).userId }, i.shipping_method)
    const lines = q.shippingOptions.map(
      (o) => `- ${o.id}: shipping ${o.cost ? $(o.cost) : "free"}, tax ${$(o.tax)}, total ${$(o.total)} (${o.description})`
    )
    return {
      text: [
        `Subtotal ${$(q.subtotal)} for ${q.itemCount} item${q.itemCount === 1 ? "" : "s"}.`,
        ...lines,
        q.amountToFreeShipping > 0 && q.itemCount > 0 ? `Add ${$(q.amountToFreeShipping)} more for free standard shipping.` : "",
        q.hasIssues ? "Some bag lines have availability problems; fix them before checkout." : "",
      ]
        .filter(Boolean)
        .join("\n"),
      data: {
        subtotal: q.subtotal,
        itemCount: q.itemCount,
        hasIssues: q.hasIssues,
        shippingOptions: q.shippingOptions,
        selected: q.selected,
        freeShippingThreshold: q.freeShippingThreshold,
        amountToFreeShipping: q.amountToFreeShipping,
        taxRate: q.taxRate,
      },
    }
  }),

  def(specs.listAddresses, async (a) => {
    const list = await listAddresses(needUser(a).userId)
    return {
      text: list.length
        ? list
            .map((x) => `- ${x.id}${x.isDefault ? " (default)" : ""}: ${x.fullName}, ${x.line1}${x.line2 ? `, ${x.line2}` : ""}, ${x.city}, ${x.region} ${x.postalCode}, ${x.country}`)
            .join("\n")
        : "No saved addresses. Pass a full address to checkout.",
      data: { addresses: list },
    }
  }),

  def(specs.checkout, async (a, i, ctx) => {
    const actor = needUser(a)
    if (!i.address_id && !i.address)
      throw new ShopError("invalid_request", "Provide address_id (from list_addresses) or a full address to deliver to.")
    const order = await checkout(actor, {
      address: i.address_id ? { addressId: i.address_id } : { address: i.address!, save: i.save_address },
      shippingMethod: i.shipping_method,
      payment: { type: "wallet" },
    })
    return { text: `Order placed.\n${orderText(order)}`, data: orderData(order, ctx.origin) }
  }),

  def(specs.createPaymentLink, async (a, i, ctx) => {
    const actor = needUser(a)
    if (!i.address_id && !i.address)
      throw new ShopError("invalid_request", "Provide address_id (from list_addresses) or a full address to deliver to.")
    const { link, row } = await createPaymentLink(actor, {
      address: i.address_id ? { addressId: i.address_id } : { address: i.address! },
      shippingMethod: i.shipping_method,
      note: i.note,
      taskId: ctx.tasks ? newTaskId() : undefined,
    })
    const text = `${paymentLinkText(link, ctx.origin)}\nSend the account owner this link: ${ctx.origin}${link.url}\nThen call wait_for_payment with payment_link_id ${link.id} to find out when they pay.`
    return { text, data: paymentLinkData(link, ctx.origin), task: ctx.tasks ? await taskFromLink(row, ctx.origin) : undefined }
  }),

  def(specs.getPaymentLink, async (a, i, ctx) => {
    const l = await getPaymentLink(needUser(a).userId, i.payment_link_id)
    return { text: paymentLinkText(l, ctx.origin), data: paymentLinkData(l, ctx.origin) }
  }),

  def(specs.cancelPaymentLink, async (a, i, ctx) => {
    const l = await cancelPaymentLink(needUser(a), i.payment_link_id)
    return { text: `Payment link ${l.id} has been cancelled. The account owner can no longer pay it.`, data: paymentLinkData(l, ctx.origin) }
  }),

  def(specs.waitForPayment, async (a, i, ctx) => {
    const actor = needUser(a)
    const { link, timedOut } = await waitForPayment(actor.userId, i.payment_link_id, (i.timeout_seconds ?? 25) * 1000, ctx.signal)
    const order = link.orderNumber ? await getOrder(actor.userId, link.orderNumber) : null
    const text = timedOut
      ? `Still waiting: the account owner hasn't paid yet. Call wait_for_payment again to keep waiting (the link expires ${link.expiresAt}).`
      : `${paymentLinkSummary(link, ctx.origin)}${order ? `\n${orderText(order)}` : ""}`
    return { text, data: { ...paymentLinkData(link, ctx.origin), timedOut, order: order ? orderData(order, ctx.origin) : null } }
  }),

  def(specs.getWallet, async (a, i) => {
    const w = await getWallet(needUser(a).userId, i.limit ?? 10)
    const tx = w.transactions.map(
      (t) => `- ${t.createdAt.slice(0, 10)} ${t.amount < 0 ? "-" : "+"}${$(Math.abs(t.amount))} ${t.description}${t.clientName ? ` (${t.clientName})` : ""}${t.orderNumber ? ` ${t.orderNumber}` : ""}`
    )
    return {
      text: [`Wallet balance: ${$(w.balance)}.`, ...(tx.length ? ["Recent activity:", ...tx] : ["No activity yet."])].join("\n"),
      data: { balance: w.balance, transactions: w.transactions },
    }
  }),

  def(specs.listOrders, async (a, i, ctx) => {
    const list = await listOrders(needUser(a).userId, { limit: i.limit ?? 10, offset: i.offset })
    return {
      text: list.length
        ? list.map((o) => `- ${o.number} · ${o.status} · ${$(o.total)} · ${o.createdAt.slice(0, 10)} · ${o.itemCount} item${o.itemCount === 1 ? "" : "s"}${o.placedVia !== "web" && o.clientName ? ` · via ${o.clientName}` : ""}`).join("\n")
        : "No orders yet.",
      data: { orders: list.map((o) => orderData(o, ctx.origin)) },
    }
  }),

  def(specs.getOrder, async (a, i, ctx) => {
    const o = await getOrder(needUser(a).userId, i.order_number)
    return { text: orderText(o), data: orderData(o, ctx.origin) }
  }),

  def(specs.cancelOrder, async (a, i, ctx) => {
    const o = await cancelOrder(needUser(a), i.order_number)
    return { text: `Order ${o.number} has been cancelled${o.refundedTo ? ` and refunded to ${o.refundedTo}` : ""}.\n${orderText(o)}`, data: orderData(o, ctx.origin) }
  }),

  def(specs.requestRefund, async (a, i, ctx) => {
    const o = await requestRefund(needUser(a), i.order_number, { sku: i.sku, reason: i.reason })
    return { text: `Refund requested for ${i.sku} on order ${o.number}. We will review it and get back to the account owner.\n${orderText(o)}`, data: orderData(o, ctx.origin) }
  }),
]

export const toolsByName = new Map(tools.map((t) => [t.spec.name, t]))
export const publicTools = tools.filter((t) => t.spec.auth === "public")
