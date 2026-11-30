/**
 * Activity log, pure part: vocabulary, redaction, REST route mapping and the plain-sentence summaries.
 * No server imports, so it is unit-tested and the Account > Activity page can share the vocabulary.
 */
import { formatMoney } from "./money"

export const ACTIVITY_CHANNELS = ["mcp", "api", "webmcp", "markdown", "web", "oauth", "auth", "account"] as const
export type ActivityChannel = (typeof ACTIVITY_CHANNELS)[number]
export const ACTIVITY_ACTOR_TYPES = ["agent", "api_key", "person"] as const
export type ActivityActorType = (typeof ACTIVITY_ACTOR_TYPES)[number]

export const isActivityChannel = (v: unknown): v is ActivityChannel => (ACTIVITY_CHANNELS as readonly unknown[]).includes(v)

/** How long rows live, and the most rows kept per account. Pruning is opportunistic. */
export const ACTIVITY_RETENTION_DAYS = 30
export const ACTIVITY_MAX_ROWS = 5000
export const ACTIVITY_INPUT_MAX = 2048

/* ------------------------------ Redaction ------------------------------ */

const REDACTED = "[redacted]"

/** Keys (lower-cased, punctuation removed) containing one of these never keep their value. */
const SECRET_FRAGMENTS = [
  "password",
  "passwd",
  "secret",
  "token",
  "authorization",
  "cookie",
  "cvc",
  "cvv",
  "totp",
  "signature",
  "apikey",
  "credential",
  "whsec",
  "privatekey",
  "verifier",
  "bearer",
  "session",
]
/** Keys that are secrets only when they are exactly this (too generic to match as a fragment). */
const SECRET_EXACT = new Set(["code", "key", "otp", "pin", "pan", "secret"])
const CARD_NUMBER_KEYS = new Set(["number", "cardnumber", "card"])

function luhn(digits: string) {
  let sum = 0
  let alt = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48
    if (alt) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
    alt = !alt
  }
  return sum % 10 === 0
}

/** Mask anything in a free-text value that looks like a key, secret or card number. Keeps last4 of cards. */
export function maskSecretsInText(text: string): string {
  return text
    .replace(/pk_live_[A-Za-z0-9]+/g, "pk_live_…")
    .replace(/whsec_[A-Za-z0-9+/=_-]+/g, "whsec_…")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, "$1 …")
    .replace(/(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/g, (m) => {
      const digits = m.replace(/\D/g, "")
      return digits.length >= 13 && digits.length <= 19 && luhn(digits) ? `•••• ${digits.slice(-4)}` : m
    })
}

const normKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "")

function isSecretKey(k: string) {
  const n = normKey(k)
  return SECRET_EXACT.has(n) || SECRET_FRAGMENTS.some((f) => n.includes(f))
}

const MAX_STRING = 300
const MAX_ITEMS = 25
const MAX_KEYS = 40
const MAX_DEPTH = 6

/** Deep copy with secrets removed and big values shortened. Never throws. */
export function redact(value: unknown, depth = 0, key = ""): unknown {
  if (value === null || value === undefined) return value ?? null
  if (key && CARD_NUMBER_KEYS.has(normKey(key)) && (typeof value === "string" || typeof value === "number")) {
    const digits = String(value).replace(/\D/g, "")
    if (digits.length >= 12) return `•••• ${digits.slice(-4)}`
  }
  if (key && isSecretKey(key)) return REDACTED
  switch (typeof value) {
    case "string": {
      const s = maskSecretsInText(value)
      return s.length > MAX_STRING ? `${s.slice(0, MAX_STRING)}…` : s
    }
    case "number":
    case "boolean":
      return value
    case "bigint":
      return String(value)
    case "object": {
      if (depth >= MAX_DEPTH) return "[…]"
      if (Array.isArray(value)) {
        const out = value.slice(0, MAX_ITEMS).map((v) => redact(v, depth + 1))
        if (value.length > MAX_ITEMS) out.push(`…(+${value.length - MAX_ITEMS} more)`)
        return out
      }
      const out: Record<string, unknown> = {}
      let n = 0
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v === undefined || typeof v === "function") continue
        if (++n > MAX_KEYS) {
          out["…"] = "more fields omitted"
          break
        }
        out[k] = redact(v, depth + 1, k)
      }
      return out
    }
    default:
      return null
  }
}

/** Redact, then serialise to at most `max` characters of JSON. Null when there is nothing to keep. */
export function serializeInput(value: unknown, max = ACTIVITY_INPUT_MAX): string | null {
  if (value === undefined || value === null) return null
  const clean = redact(value)
  if (clean && typeof clean === "object" && !Array.isArray(clean) && Object.keys(clean).length === 0) return null
  let json: string
  try {
    json = JSON.stringify(clean)
  } catch {
    return null
  }
  if (json.length <= max) return json
  // Escaping the preview grows it, so shrink until the whole thing fits.
  let n = max - 48
  let out = JSON.stringify({ _truncated: true, preview: json.slice(0, n) })
  while (out.length > max && n > 0) {
    n -= Math.max(8, out.length - max)
    out = JSON.stringify({ _truncated: true, preview: json.slice(0, Math.max(n, 0)) })
  }
  return out
}

/* ------------------------------- REST map ------------------------------- */

interface RouteDef {
  method: string
  template: string
  op: string
  /** Logged by its own semantic row elsewhere (or never): the generic REST row is skipped. */
  skip?: boolean
}

const ROUTES: RouteDef[] = [
  { method: "GET", template: "/api/v1/products", op: "search_products" },
  { method: "GET", template: "/api/v1/products/{slug}", op: "get_product" },
  { method: "GET", template: "/api/v1/categories", op: "list_categories" },
  { method: "GET", template: "/api/v1/cart", op: "view_cart" },
  { method: "DELETE", template: "/api/v1/cart", op: "clear_cart" },
  { method: "POST", template: "/api/v1/cart/items", op: "add_to_cart" },
  { method: "PATCH", template: "/api/v1/cart/items/{sku}", op: "update_cart_item" },
  { method: "DELETE", template: "/api/v1/cart/items/{sku}", op: "remove_from_cart" },
  { method: "POST", template: "/api/v1/checkout/quote", op: "get_checkout_quote" },
  { method: "POST", template: "/api/v1/checkout", op: "checkout" },
  { method: "GET", template: "/api/v1/orders", op: "list_orders" },
  { method: "GET", template: "/api/v1/orders/{order_number}", op: "get_order" },
  { method: "POST", template: "/api/v1/orders/{order_number}/cancel", op: "cancel_order" },
  { method: "POST", template: "/api/v1/orders/{order_number}/refund-request", op: "request_refund" },
  { method: "GET", template: "/api/v1/wallet", op: "get_wallet" },
  { method: "POST", template: "/api/v1/wallet/topup", op: "top_up_wallet" },
  { method: "GET", template: "/api/v1/addresses", op: "list_addresses" },
  { method: "POST", template: "/api/v1/addresses", op: "add_address" },
  { method: "PATCH", template: "/api/v1/addresses/{id}", op: "update_address" },
  { method: "DELETE", template: "/api/v1/addresses/{id}", op: "delete_address" },
  { method: "GET", template: "/api/v1/payment-methods", op: "list_payment_methods" },
  { method: "GET", template: "/api/v1/payment-links", op: "list_payment_links" },
  { method: "POST", template: "/api/v1/payment-links", op: "create_payment_link" },
  { method: "GET", template: "/api/v1/payment-links/{payment_link_id}", op: "get_payment_link" },
  { method: "POST", template: "/api/v1/payment-links/{payment_link_id}/cancel", op: "cancel_payment_link" },
  { method: "GET", template: "/api/v1/payment-links/{payment_link_id}/wait", op: "wait_for_payment" },
  { method: "GET", template: "/api/v1/events", op: "list_events" },
  { method: "GET", template: "/api/v1/me", op: "whoami" },
]

/** Prefixes that never get a generic REST row: the feed itself, and account security (logged as `auth` / `oauth` rows). */
const SKIPPED_PREFIXES = ["/api/v1/activity", "/api/v1/auth", "/api/v1/me/2fa", "/api/v1/api-keys", "/api/v1/agents"]

const compiled = ROUTES.map((r) => {
  const names: string[] = []
  const re = new RegExp(
    `^${r.template.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, (_m, n: string) => (names.push(n), "([^/]+)"))}/?$`
  )
  return { ...r, re, names }
})

export interface ApiRoute {
  /** `GET /api/v1/products/{slug}` */
  action: string
  /** Canonical operation name shared with the MCP tools (`search_products`...), or null when unknown. */
  op: string | null
  params: Record<string, string>
  skip: boolean
}

export function matchApiRoute(method: string, pathname: string): ApiRoute {
  const m = method.toUpperCase()
  if (SKIPPED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)))
    return { action: `${m} ${pathname}`, op: null, params: {}, skip: true }
  for (const r of compiled) {
    if (r.method !== m) continue
    const hit = r.re.exec(pathname)
    if (!hit) continue
    const params: Record<string, string> = {}
    r.names.forEach((n, i) => {
      try {
        params[n] = decodeURIComponent(hit[i + 1]!)
      } catch {
        params[n] = hit[i + 1]!
      }
    })
    return { action: `${m} ${r.template}`, op: r.op, params, skip: false }
  }
  return { action: `${m} ${pathname.slice(0, 120)}`, op: null, params: {}, skip: false }
}

/* ------------------------------- Summaries ------------------------------- */

type Json = Record<string, any>
export interface SummaryContext {
  input?: Json | null
  /** The structured result (MCP `structuredContent`, REST JSON body). */
  data?: Json | null
  error?: { code?: string; message?: string } | null
}

const $ = formatMoney
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null)
const str = (v: unknown) => (typeof v === "string" && v ? v : null)
const clip = (s: string, n = 80) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const money = (v: unknown) => (num(v) == null ? null : $(num(v)!))
const opts = (o: unknown) => (o && typeof o === "object" ? Object.values(o as Json).filter(Boolean).join(" / ") : "")

function bagLine(data: Json | null | undefined, sku: string | null) {
  const line = sku ? (data?.lines as Json[] | undefined)?.find((l) => l.sku === sku) : undefined
  if (!line) return sku ?? "an item"
  const o = opts(line.options)
  return `${line.name}${o ? ` (${o})` : ""}`
}

const count = (data: Json | null | undefined, ...keys: string[]) => {
  for (const k of keys) if (Array.isArray(data?.[k])) return (data![k] as unknown[]).length
  return null
}

/** Why something failed, in a few words, for "Tried to ... · reason". */
export function failureReason(err: { code?: string; message?: string } | null | undefined): string {
  const message = (err?.message ?? "").trim()
  switch (err?.code) {
    case "limit_exceeded": {
      const per = /over the (₹[\d,]+(?:\.\d\d)?) per-order limit/i.exec(message)
      if (per) return `over the ${per[1]} per-order limit`
      const mon = /over its (₹[\d,]+(?:\.\d\d)?) monthly limit/i.exec(message)
      if (mon) return `over the ${mon[1]} monthly limit`
      break
    }
    case "insufficient_funds":
      return "the wallet balance is too low"
    case "unauthorized":
      return "not signed in"
  }
  if (!message) return "it didn't go through"
  return clip(message.replace(/\s+/g, " ").replace(/[.!]+$/, ""), 90)
}

const VERBS: Record<string, (i: Json) => string> = {
  checkout: () => "check out",
  add_to_cart: (i) => `add ${str(i.sku) ?? "an item"} to the bag`,
  update_cart_item: (i) => `change ${str(i.sku) ?? "an item"} in the bag`,
  remove_from_cart: (i) => `remove ${str(i.sku) ?? "an item"} from the bag`,
  create_payment_link: () => "ask the owner to pay",
  cancel_payment_link: () => "withdraw a payment request",
  get_payment_link: () => "check a payment request",
  wait_for_payment: () => "wait for a payment",
  cancel_order: (i) => `cancel order ${str(i.order_number) ?? ""}`.trim(),
  request_refund: (i) => `ask for a refund${str(i.order_number) ? ` on order ${i.order_number}` : ""}`,
  get_order: (i) => `look up order ${str(i.order_number) ?? ""}`.trim(),
  get_product: (i) => `view ${str(i.slug) ?? "a product"}`,
  top_up_wallet: () => "add funds to the wallet",
  get_checkout_quote: () => "price the bag",
}

/** One plain sentence describing a successful or failed operation. Never includes secrets. */
export function summarize(op: string, ctx: SummaryContext): string {
  const i: Json = ctx.input ?? {}
  const d = ctx.data
  if (ctx.error) {
    const verb = VERBS[op]?.(i) ?? op.replace(/_/g, " ")
    return `Tried to ${verb} · ${failureReason(ctx.error)}`
  }
  switch (op) {
    case "search_products": {
      const q = str(i.query ?? i.q)
      const total = num(d?.total) ?? count(d, "items")
      const what = q ? `Searched for “${clip(q, 60)}”` : str(i.category) ? `Browsed ${i.category}` : "Browsed the catalogue"
      return total == null ? what : `${what} · ${plural(total, "result")}`
    }
    case "get_product":
      return `Viewed ${str(d?.name) ?? str(i.slug) ?? "a product"}`
    case "list_categories":
      return "Listed the categories"
    case "get_shipping_info":
      return "Looked up shipping and returns"
    case "whoami":
      return "Checked the account, wallet and spending limits"
    case "view_cart": {
      const n = num(d?.itemCount)
      return n == null ? "Looked at the bag" : n === 0 ? "Looked at the bag · empty" : `Looked at the bag · ${plural(n, "item")}, ${money(d?.subtotal) ?? ""}`.replace(/, $/, "")
    }
    case "add_to_cart": {
      const qty = num(i.quantity ?? i.qty) ?? 1
      const total = money(d?.subtotal)
      return `Added ${qty} × ${bagLine(d, str(i.sku))} to the bag${total ? ` · bag total ${total}` : ""}`
    }
    case "update_cart_item": {
      const qty = num(i.quantity ?? i.qty)
      const name = bagLine(d, str(i.sku))
      return qty === 0 ? `Removed ${str(i.sku) ?? "an item"} from the bag` : `Changed ${name} quantity${qty != null ? ` to ${qty}` : ""}`
    }
    case "remove_from_cart":
      return `Removed ${str(i.sku) ?? "an item"} from the bag`
    case "clear_cart":
      return "Emptied the bag"
    case "get_checkout_quote": {
      const sub = money(d?.subtotal)
      return sub ? `Priced the bag · subtotal ${sub}` : "Priced the bag"
    }
    case "list_addresses": {
      const n = count(d, "addresses", "items")
      return n == null ? "Listed saved addresses" : `Listed saved addresses · ${n}`
    }
    case "add_address":
      return "Saved a delivery address"
    case "update_address":
      return "Updated a saved address"
    case "delete_address":
      return "Removed a saved address"
    case "list_payment_methods":
      return "Listed saved cards"
    case "checkout": {
      const number = str(d?.number)
      const total = money(d?.total)
      const how = d?.paidWith === "wallet" ? "from wallet" : str(d?.payment) ? `with ${d!.payment}` : ""
      return `Checked out ${number ?? "an order"}${total ? ` · ${total}` : ""}${how ? ` ${how}` : ""}`
    }
    case "create_payment_link": {
      const total = money(d?.total)
      return `Asked the owner to pay${total ? ` · ${total}` : ""}${str(d?.note) ? ` for “${clip(d!.note, 50)}”` : ""}`
    }
    case "get_payment_link":
      return `Checked a payment request${str(d?.status) ? ` · ${d!.status}` : ""}`
    case "cancel_payment_link":
      return "Withdrew a payment request"
    case "list_payment_links":
      return "Listed payment requests"
    case "wait_for_payment": {
      if (d?.timedOut) return "Waited for the owner to pay · still waiting"
      const status = str(d?.status)
      const order = str(d?.orderNumber)
      return `Waited for the owner to pay${status ? ` · ${status}` : ""}${status === "paid" && order ? `, order ${order}` : ""}`
    }
    case "get_wallet": {
      const b = money(d?.balance)
      return b ? `Checked the wallet · balance ${b}` : "Checked the wallet"
    }
    case "top_up_wallet":
      return `Added ${money(i.amount) ?? "funds"} to the wallet`
    case "list_orders": {
      const n = count(d, "orders", "items")
      return n == null ? "Listed orders" : `Listed orders · ${n}`
    }
    case "get_order":
      return `Looked up order ${str(d?.number) ?? str(i.order_number) ?? ""}`.trim()
    case "cancel_order":
      return `Cancelled order ${str(d?.number) ?? str(i.order_number) ?? ""}${str(d?.refundedTo) ? ` · refunded to ${d!.refundedTo}` : ""}`.trim()
    case "request_refund":
      return `Asked for a refund on ${str(i.sku) ?? "an item"} · order ${str(d?.number) ?? str(i.order_number) ?? ""}`.trim()
    case "list_events": {
      const n = count(d, "items")
      return n == null ? "Read the event log" : `Read the event log · ${plural(n, "event")}`
    }
    default:
      return op.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())
  }
}

/** Cleans and bounds the body of a REST call or the arguments of a tool call into the `input` we keep. */
export function buildInput(parts: Json | null | undefined) {
  return serializeInput(parts)
}

export { REDACTED }
