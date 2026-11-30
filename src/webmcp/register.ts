/**
 * WebMCP door: registers the shop's tools with the browser so an agent built into the browser can
 * act in this tab, as the signed-in customer (session cookie). Everything here is client-only and
 * talks to the public REST API (`/api/v1`) with `credentials: "include"`; no server code is imported.
 */
import { WEBMCP_SPECS, type WebMcpSpec } from "./tools"
import { askToConfirm } from "./confirm"

export interface WebMcpContext {
  /** Signed-in customer, or null. Read lazily so tools always see the latest state. */
  getUser(): { name: string; email: string } | null
  getLocation(): { pathname: string; search: string }
  navigate(path: string): void
  /** Called after a tool changed the bag or an order, so the header and router refresh. */
  afterChange(opts?: { cartItemCount?: number }): Promise<void> | void
}

interface ToolClient {
  requestUserInteraction?: <T>(cb: () => Promise<T> | T) => Promise<T>
  signal?: AbortSignal
}

interface ToolResult {
  content: Array<{ type: "text"; text: string }>
  isError?: boolean
}

class ToolError extends Error {}

const SIGN_IN = "Sign in to your Nimbu Mirchi account first."

/* ------------------------------ REST ------------------------------ */

/**
 * The tool being run, sent as `X-Nimbu-Tool` so the account's activity log can say which WebMCP tool made the call.
 * (If an assistant runs two tools at once the label can be the other one's; the call itself is unaffected.)
 */
let activeTool = ""
const webmcpHeaders = (): Record<string, string> => ({
  "X-Nimbu-Via": "webmcp",
  "X-Nimbu-Client": "webmcp",
  ...(activeTool ? { "X-Nimbu-Tool": activeTool } : {}),
})

async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method,
      credentials: "include",
      headers: {
        accept: "application/json",
        ...webmcpHeaders(),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ToolError("The shop could not be reached. Check the connection and try again.")
  }
  const data = (await res.json().catch(() => null)) as any
  if (!res.ok) {
    if (res.status === 401) throw new ToolError(SIGN_IN)
    throw new ToolError(data?.error?.message ?? "Something went wrong. Please try again.")
  }
  return data as T
}

function qs(params: Record<string, unknown>) {
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") u.set(k, String(v))
  const s = u.toString()
  return s ? `?${s}` : ""
}

const text = (value: unknown): ToolResult => ({
  content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
})
const usd = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100)

/* ----------------------------- handlers ----------------------------- */

type Handler = (input: any, client: ToolClient | undefined, ctx: WebMcpContext) => Promise<unknown>

function needUser(ctx: WebMcpContext) {
  const user = ctx.getUser()
  if (!user) throw new ToolError(SIGN_IN)
  return user
}

const SHIPPING_INFO = `Delivery: standard is ₹99 and free on orders of ₹1,499 or more; express is ₹249. Prices include GST. Pay from your Mirchi wallet or online through Razorpay at checkout; assistants pay from the wallet. Returns are accepted for 30 days after delivery: ask for a refund on an item from the order page.`

const handlers: Record<string, Handler> = {
  search_products: (i) =>
    api("GET", `/api/v1/products${qs({ q: i.query, category: i.category, sort: i.sort, max_price: i.max_price_paise, in_stock: i.in_stock_only, limit: i.limit, offset: i.offset })}`),
  get_product: (i) => api("GET", `/api/v1/products/${encodeURIComponent(i.slug)}`),
  list_categories: () => api("GET", "/api/v1/categories"),
  get_shipping_info: async () => SHIPPING_INFO,
  view_cart: () => api("GET", "/api/v1/cart"),

  add_to_cart: async (i, _c, ctx) => {
    const cart = await api("POST", "/api/v1/cart/items", { sku: i.sku, qty: i.quantity ?? 1 })
    await ctx.afterChange({ cartItemCount: cart?.itemCount })
    return cart
  },
  update_cart_item: async (i, _c, ctx) => {
    const cart = await api("PATCH", `/api/v1/cart/items/${encodeURIComponent(i.sku)}`, { qty: i.quantity })
    await ctx.afterChange({ cartItemCount: cart?.itemCount })
    return cart
  },
  remove_from_cart: async (i, _c, ctx) => {
    const cart = await api("DELETE", `/api/v1/cart/items/${encodeURIComponent(i.sku)}`)
    await ctx.afterChange({ cartItemCount: cart?.itemCount })
    return cart
  },
  get_checkout_quote: (i) => api("POST", "/api/v1/checkout/quote", i.shipping_method ? { shippingMethod: i.shipping_method } : {}),

  list_addresses: async (_i, _c, ctx) => {
    needUser(ctx)
    return api("GET", "/api/v1/addresses")
  },

  checkout: async (i, client, ctx) => {
    needUser(ctx)
    const method: "standard" | "express" = i.shipping_method

    // Either a saved address (given, or the default) or a brand-new one.
    let address: any
    if (i.address) {
      address = i.address
    } else {
      const { items: addresses } = await api<{ items: any[] }>("GET", "/api/v1/addresses")
      address = i.address_id ? addresses.find((a) => a.id === i.address_id) : addresses[0]
      if (!address) {
        throw new ToolError(
          i.address_id ? "That address isn't saved on the account." : "There's no delivery address on the account yet. Give an address, or add one in the account area.",
        )
      }
    }

    const quote = await api("POST", "/api/v1/checkout/quote", { shippingMethod: method })
    if (!quote.lines?.length) throw new ToolError("The bag is empty.")
    if (quote.hasIssues) throw new ToolError("Some items in the bag are unavailable. Review the bag first.")
    const total: number = quote.selected?.total ?? 0

    const wallet = await api("GET", "/api/v1/wallet?limit=1")
    if (wallet.balance < total) {
      throw new ToolError(`The wallet balance (${usd(wallet.balance)}) doesn't cover this order (${usd(total)}). The customer can top it up in their account, or use create_payment_link to let them pay online through Razorpay.`)
    }

    const where = [address.fullName, address.line1, address.city].filter(Boolean).join(", ")
    const ask = () =>
      askToConfirm({
        title: "Place this order?",
        description: "An assistant working in this tab wants to buy the items in your bag.",
        rows: [
          { label: "Items", value: String(quote.itemCount) },
          { label: "Subtotal", value: usd(quote.subtotal) },
          { label: `Shipping (${method})`, value: quote.selected?.cost ? usd(quote.selected.cost) : "Free" },
          { label: "GST (included)", value: usd(quote.selected?.tax ?? 0) },
          { label: "Total", value: usd(total) },
          { label: "Pay with", value: `Wallet (${usd(wallet.balance)} available)` },
          { label: "Deliver to", value: where || "Your default address" },
        ],
        confirmLabel: `Pay ${usd(total)}`,
      })
    // When the browser offers it, requestUserInteraction hands control to the page so the person
    // can answer; otherwise we show the same dialog directly.
    const confirmed = client?.requestUserInteraction ? await client.requestUserInteraction(ask) : await ask()
    if (!confirmed) throw new ToolError("The customer chose not to place the order. Nothing was charged.")

    const order = await api("POST", "/api/v1/checkout", {
      address: i.address ? { address: i.address, save: Boolean(i.save_address) } : { addressId: address.id },
      shippingMethod: method,
      payment: { type: "wallet" },
    })
    await ctx.afterChange({ cartItemCount: 0 })
    if (typeof order?.url === "string" && order.url.startsWith("/")) ctx.navigate(order.url)
    return order
  },

  create_payment_link: async (i, _c, ctx) => {
    needUser(ctx)
    let address: any
    if (i.address) address = { address: i.address }
    else if (i.address_id) address = { addressId: i.address_id }
    else {
      const { items: addresses } = await api<{ items: any[] }>("GET", "/api/v1/addresses")
      if (!addresses[0]) throw new ToolError("There's no delivery address on the account yet. Give an address, or add one in the account area.")
      address = { addressId: addresses[0].id }
    }
    const link = await api("POST", "/api/v1/payment-links", { address, shippingMethod: i.shipping_method, note: i.note })
    // The person is right here: take them to the payment page.
    if (typeof link?.url === "string") ctx.navigate(new URL(link.url).pathname)
    return { ...link, message: "The customer is now on the payment page. Call wait_for_payment to find out when they pay." }
  },
  get_payment_link: async (i, _c, ctx) => (needUser(ctx), api("GET", `/api/v1/payment-links/${encodeURIComponent(i.payment_link_id)}`)),
  cancel_payment_link: async (i, _c, ctx) => (needUser(ctx), api("POST", `/api/v1/payment-links/${encodeURIComponent(i.payment_link_id)}/cancel`)),
  wait_for_payment: async (i, client, ctx) => {
    needUser(ctx)
    const res = await fetch(`/api/v1/payment-links/${encodeURIComponent(i.payment_link_id)}/wait${qs({ timeout: i.timeout_seconds })}`, {
      credentials: "include",
      headers: { accept: "application/json", ...webmcpHeaders() },
      signal: client?.signal,
    }).catch(() => null)
    if (!res) throw new ToolError("The shop could not be reached. Check the connection and try again.")
    const data = (await res.json().catch(() => null)) as any
    if (!res.ok) throw new ToolError(data?.error?.message ?? "Something went wrong. Please try again.")
    if (data?.status === "paid") await ctx.afterChange()
    return data
  },

  get_wallet: async (i, _c, ctx) => (needUser(ctx), api("GET", `/api/v1/wallet${qs({ limit: i.limit })}`)),
  list_orders: async (i, _c, ctx) => (needUser(ctx), api("GET", `/api/v1/orders${qs({ limit: i.limit, offset: i.offset })}`)),
  get_order: async (i, _c, ctx) => (needUser(ctx), api("GET", `/api/v1/orders/${encodeURIComponent(i.order_number)}`)),
  cancel_order: async (i, _c, ctx) => {
    needUser(ctx)
    const order = await api("POST", `/api/v1/orders/${encodeURIComponent(i.order_number)}/cancel`)
    await ctx.afterChange()
    return order
  },
  request_refund: async (i, _c, ctx) => {
    needUser(ctx)
    const r = await api("POST", `/api/v1/orders/${encodeURIComponent(i.order_number)}/refund-request`, { sku: i.sku, reason: i.reason })
    await ctx.afterChange()
    return r
  },

  whoami: async (_i, _c, ctx) => {
    if (!ctx.getUser()) return { signedIn: false, message: SIGN_IN }
    try {
      return { signedIn: true, ...(await api("GET", "/api/v1/me")) }
    } catch (e) {
      if (e instanceof ToolError && e.message === SIGN_IN) return { signedIn: false, message: SIGN_IN }
      throw e
    }
  },

  get_current_page: async (_i, _c, ctx) => {
    const { pathname, search } = ctx.getLocation()
    const params = new URLSearchParams(search)
    const base = { path: pathname + search, signedIn: Boolean(ctx.getUser()) }
    let m: RegExpExecArray | null
    if (pathname === "/") return { ...base, page: "home" }
    if ((m = /^\/p\/([^/]+)/.exec(pathname))) {
      const slug = decodeURIComponent(m[1]!)
      const product = await api("GET", `/api/v1/products/${encodeURIComponent(slug)}`).catch(() => null)
      return { ...base, page: "product", slug, product }
    }
    if ((m = /^\/c\/([^/]+)/.exec(pathname))) return { ...base, page: "category", category: decodeURIComponent(m[1]!) }
    if (pathname.startsWith("/search")) return { ...base, page: "search", query: params.get("q") ?? "" }
    if (pathname.startsWith("/cart")) return { ...base, page: "cart", cart: await api("GET", "/api/v1/cart").catch(() => null) }
    if (pathname.startsWith("/checkout")) return { ...base, page: "checkout" }
    if ((m = /^\/pay\/([^/]+)/.exec(pathname))) return { ...base, page: "payment_request", paymentLinkId: decodeURIComponent(m[1]!) }
    if (pathname.includes("/orders")) return { ...base, page: "orders" }
    if (pathname.startsWith("/account")) return { ...base, page: "account" }
    return { ...base, page: pathname.slice(1) || "home" }
  },

  navigate: async (i, _c, ctx) => {
    const path = String(i.path ?? "")
    if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/api/")) {
      throw new ToolError("Give a path on this shop that starts with /, such as /cart or /p/<slug>.")
    }
    ctx.navigate(path)
    return { ok: true, path }
  },
}

/* --------------------------- registration --------------------------- */

const UNTRUSTED = new Set(["search_products", "get_product"])

function buildTool(spec: WebMcpSpec, ctx: WebMcpContext) {
  return {
    name: spec.name,
    title: spec.title,
    description: spec.description,
    inputSchema: spec.inputSchema,
    annotations: {
      readOnlyHint: spec.readOnly,
      consequentialHint: spec.consequential,
      untrustedContentHint: UNTRUSTED.has(spec.name),
    },
    async execute(input: unknown, client?: ToolClient): Promise<ToolResult> {
      try {
        const parsed = spec.input.safeParse(input ?? {})
        if (!parsed.success) {
          const why = parsed.error.issues.map((x) => `${x.path.join(".") || "input"}: ${x.message}`).join("; ")
          throw new ToolError(`Check the arguments: ${why}`)
        }
        activeTool = spec.name
        const out = await handlers[spec.name]!(parsed.data, client, ctx)
        return text(out)
      } catch (e) {
        const message = e instanceof ToolError ? e.message : "Something went wrong. Please try again."
        if (!(e instanceof ToolError)) console.error("[webmcp]", spec.name, e)
        return { content: [{ type: "text", text: message }], isError: true }
      }
    },
  }
}

interface ModelContextLike {
  registerTool(tool: unknown, options?: { signal?: AbortSignal }): unknown
  unregisterTool?(name: string): unknown
}

/** Current spec: `document.modelContext`. Early origin-trial builds exposed `navigator.modelContext`. */
export function getModelContext(): ModelContextLike | null {
  if (typeof document === "undefined") return null
  const mc = (document as any).modelContext ?? (typeof navigator !== "undefined" ? (navigator as any).modelContext : null)
  return mc && typeof mc.registerTool === "function" ? (mc as ModelContextLike) : null
}

/** Registers every shop tool. Returns a cleanup that unregisters them. No-op when WebMCP is absent. */
export function registerWebMcpTools(ctx: WebMcpContext): () => void {
  const mc = getModelContext()
  if (!mc) return () => {}
  const controller = new AbortController()
  const names: string[] = []
  for (const spec of WEBMCP_SPECS) {
    try {
      const r = mc.registerTool(buildTool(spec, ctx), { signal: controller.signal })
      names.push(spec.name)
      if (r && typeof (r as Promise<unknown>).catch === "function") {
        ;(r as Promise<unknown>).catch((e) => console.warn("[webmcp] could not register", spec.name, e))
      }
    } catch (e) {
      console.warn("[webmcp] could not register", spec.name, e)
    }
  }
  return () => {
    controller.abort()
    // Older builds have no signal support and unregister by name instead.
    if (typeof mc.unregisterTool === "function") {
      for (const n of names) {
        try {
          void mc.unregisterTool(n)
        } catch {
          /* already gone */
        }
      }
    }
  }
}
