import { sql } from "drizzle-orm"
import {
  index,
  int,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

/** All timestamps are epoch milliseconds stored as integers. */
const ts = (name: string) => int(name).notNull().default(sql`(unixepoch() * 1000)`)

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: ts("created_at"),
    totpSecret: text("totp_secret"),
    totpEnabled: int("totp_enabled", { mode: "boolean" }).notNull().default(false),
    failedLogins: int("failed_logins").notNull().default(0),
    lockedUntil: int("locked_until"),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)]
)

export const sessions = sqliteTable(
  "sessions",
  {
    /** SHA-256 (hex) of the random session token held in the cookie. */
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    createdAt: ts("created_at"),
    expiresAt: int("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at"),
    userAgent: text("user_agent"),
    ip: text("ip"),
    twoFactorPending: int("two_factor_pending", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (t) => [index("sessions_user_idx").on(t.userId)]
)

export const addresses = sqliteTable(
  "addresses",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    fullName: text("full_name").notNull(),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city").notNull(),
    region: text("region").notNull(),
    postalCode: text("postal_code").notNull(),
    country: text("country").notNull().default("IN"),
    phone: text("phone"),
    isDefault: int("is_default", { mode: "boolean" }).notNull().default(false),
    createdAt: ts("created_at"),
  },
  (t) => [index("addresses_user_idx").on(t.userId)]
)

export const paymentMethods = sqliteTable(
  "payment_methods",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    brand: text("brand").notNull(),
    last4: text("last4").notNull(),
    expMonth: int("exp_month").notNull(),
    expYear: int("exp_year").notNull(),
    isDefault: int("is_default", { mode: "boolean" }).notNull().default(false),
    createdAt: ts("created_at"),
  },
  (t) => [index("payment_methods_user_idx").on(t.userId)]
)

export const carts = sqliteTable(
  "carts",
  {
    /** Also the value of the `pb_cart` cookie for guest carts. */
    id: text("id").primaryKey(),
    userId: text("user_id"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [uniqueIndex("carts_user_idx").on(t.userId)]
)

export const cartItems = sqliteTable(
  "cart_items",
  {
    id: text("id").primaryKey(),
    cartId: text("cart_id").notNull(),
    sku: text("sku").notNull(),
    qty: int("qty").notNull(),
    addedAt: ts("added_at"),
  },
  (t) => [uniqueIndex("cart_items_cart_sku_idx").on(t.cartId, t.sku)]
)

export const orders = sqliteTable(
  "orders",
  {
    id: text("id").primaryKey(),
    number: text("number").notNull(),
    userId: text("user_id").notNull(),
    status: text("status").notNull().default("paid"),
    subtotal: int("subtotal").notNull(),
    shippingMethod: text("shipping_method").notNull(),
    shippingCost: int("shipping_cost").notNull(),
    tax: int("tax").notNull(),
    total: int("total").notNull(),
    paidWith: text("paid_with").notNull(),
    cardBrand: text("card_brand"),
    cardLast4: text("card_last4"),
    placedVia: text("placed_via").notNull().default("web"),
    clientId: text("client_id"),
    clientName: text("client_name"),
    shippingAddress: text("shipping_address", { mode: "json" }).notNull(),
    refundedTo: text("refunded_to"),
    /** Set when the order was paid through a payment link an agent created. */
    paymentLinkId: text("payment_link_id"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [
    uniqueIndex("orders_number_idx").on(t.number),
    index("orders_user_idx").on(t.userId),
  ]
)

export const orderItems = sqliteTable(
  "order_items",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id").notNull(),
    sku: text("sku").notNull(),
    productSlug: text("product_slug").notNull(),
    name: text("name").notNull(),
    options: text("options", { mode: "json" }).notNull(),
    unitPrice: int("unit_price").notNull(),
    qty: int("qty").notNull(),
    image: text("image").notNull(),
  },
  (t) => [index("order_items_order_idx").on(t.orderId)]
)

export const wallets = sqliteTable("wallets", {
  userId: text("user_id").primaryKey(),
  balance: int("balance").notNull().default(0),
  updatedAt: ts("updated_at"),
})

export const walletTransactions = sqliteTable(
  "wallet_transactions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** topup | purchase | refund */
    type: text("type").notNull(),
    /** Signed cents: positive adds to the balance, negative spends it. */
    amount: int("amount").notNull(),
    balanceAfter: int("balance_after").notNull(),
    description: text("description").notNull(),
    clientId: text("client_id"),
    clientName: text("client_name"),
    orderId: text("order_id"),
    createdAt: ts("created_at"),
  },
  (t) => [index("wallet_tx_user_idx").on(t.userId, t.createdAt)]
)

export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    prefix: text("prefix").notNull(),
    hash: text("hash").notNull(),
    scopes: text("scopes", { mode: "json" }).$type<string[]>().notNull(),
    createdAt: ts("created_at"),
    lastUsedAt: int("last_used_at"),
    revokedAt: int("revoked_at"),
  },
  (t) => [uniqueIndex("api_keys_hash_idx").on(t.hash), index("api_keys_user_idx").on(t.userId)]
)

/** One row per connected agent (an API key or an OAuth client) with its spending limits. */
export const agentLimits = sqliteTable(
  "agent_limits",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** api_key | oauth */
    kind: text("kind").notNull(),
    /** API key id or OAuth client id. */
    clientId: text("client_id").notNull(),
    clientName: text("client_name").notNull(),
    perOrderLimit: int("per_order_limit"),
    monthlyLimit: int("monthly_limit"),
    enabled: int("enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: ts("created_at"),
    lastUsedAt: int("last_used_at"),
    /** `{ name, version }` from the client's MCP `initialize`, remembered because the server is stateless. Used to recognise the agent. */
    clientInfo: text("client_info"),
  },
  (t) => [uniqueIndex("agent_limits_client_idx").on(t.userId, t.kind, t.clientId)]
)

export const refundRequests = sqliteTable(
  "refund_requests",
  {
    id: text("id").primaryKey(),
    orderId: text("order_id").notNull(),
    userId: text("user_id").notNull(),
    sku: text("sku").notNull(),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("pending"),
    createdAt: ts("created_at"),
  },
  (t) => [index("refund_requests_order_idx").on(t.orderId)]
)

/** Units sold per SKU. Availability = catalog stock - sold. */
export const stockAdjustments = sqliteTable("stock_adjustments", {
  sku: text("sku").primaryKey(),
  sold: int("sold").notNull().default(0),
})

/** A request from an agent (or the web) asking the account owner to pay for a snapshot of a bag. */
export const paymentLinks = sqliteTable(
  "payment_links",
  {
    /** Public token: `pl_` + 24 URL-safe characters. */
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** web | api | mcp | webmcp */
    createdVia: text("created_via").notNull(),
    clientId: text("client_id"),
    clientName: text("client_name"),
    /** open | paid | declined | cancelled | expired */
    status: text("status").notNull().default("open"),
    lines: text("lines", { mode: "json" }).notNull(),
    shippingAddress: text("shipping_address", { mode: "json" }).notNull(),
    shippingMethod: text("shipping_method").notNull(),
    subtotal: int("subtotal").notNull(),
    shippingCost: int("shipping_cost").notNull(),
    tax: int("tax").notNull(),
    total: int("total").notNull(),
    note: text("note"),
    expiresAt: int("expires_at").notNull(),
    orderId: text("order_id"),
    orderNumber: text("order_number"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
    resolvedAt: int("resolved_at"),
    /** Set when the link was created as an MCP Tasks task (`io.modelcontextprotocol/tasks`). */
    taskId: text("task_id"),
    /** REST `callback_url`: signed (Standard Webhooks) POST when the link is resolved. */
    callbackUrl: text("callback_url"),
    callbackSecret: text("callback_secret"),
  },
  (t) => [
    index("payment_links_user_idx").on(t.userId, t.createdAt),
    uniqueIndex("payment_links_task_idx").on(t.taskId),
  ]
)

/** Append-only per-user event log. `seq` is the cursor the Events protocol is served from. */
export const shopEvents = sqliteTable(
  "shop_events",
  {
    seq: int("seq").primaryKey({ autoIncrement: true }),
    id: text("id").notNull(),
    userId: text("user_id").notNull(),
    type: text("type").notNull(),
    subject: text("subject").notNull(),
    data: text("data", { mode: "json" }).notNull(),
    createdAt: ts("created_at"),
  },
  (t) => [uniqueIndex("shop_events_id_idx").on(t.id), index("shop_events_user_idx").on(t.userId, t.seq)]
)

/**
 * MCP Events webhook subscriptions (`events/subscribe`). Keyed by (principal, url, name, arguments);
 * `id` is derived from that key. `cursorSeq` is the delivery watermark in `shop_events.seq`.
 */
export const eventSubscriptions = sqliteTable(
  "event_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** `<userId>:<clientId>`, the authenticated subject. */
    principal: text("principal").notNull(),
    name: text("name").notNull(),
    /** Canonical JSON of the subscription arguments. */
    arguments: text("arguments").notNull(),
    url: text("url").notNull(),
    secret: text("secret").notNull(),
    /** The secret before the last rotation, still used to dual-sign until `previous_secret_until`. */
    previousSecret: text("previous_secret"),
    previousSecretUntil: int("previous_secret_until"),
    cursorSeq: int("cursor_seq").notNull().default(0),
    expiresAt: int("expires_at").notNull(),
    verifiedAt: int("verified_at"),
    active: int("active", { mode: "boolean" }).notNull().default(true),
    lastDeliveryAt: int("last_delivery_at"),
    lastError: text("last_error"),
    failedSince: int("failed_since"),
    /** Short lease so only one worker delivers for a subscription at a time. */
    leaseUntil: int("lease_until"),
    createdAt: ts("created_at"),
    updatedAt: ts("updated_at"),
  },
  (t) => [index("event_subscriptions_user_idx").on(t.userId), index("event_subscriptions_principal_url_idx").on(t.principal, t.url)]
)

/**
 * Per-account activity timeline (Account > Activity): what agents and the owner did, in order.
 * Separate from `shop_events`, which only holds state changes for the Events protocol and webhooks.
 * `seq` is the cursor the live feed is served from. Inputs are redacted and truncated before storage.
 */
export const activityLog = sqliteTable(
  "activity_log",
  {
    seq: int("seq").primaryKey({ autoIncrement: true }),
    id: text("id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: ts("created_at"),
    /** mcp | api | webmcp | markdown | web | oauth | auth */
    channel: text("channel").notNull(),
    /** agent | api_key | person */
    actorType: text("actor_type").notNull(),
    /** OAuth client id or API key id; null for the account owner. */
    actorId: text("actor_id"),
    actorName: text("actor_name"),
    /** Machine name: a tool name, `tasks/get`, `GET /api/v1/products`, `signin.failed`... */
    action: text("action").notNull(),
    /** One plain sentence for a person. */
    summary: text("summary").notNull(),
    /** Redacted, truncated JSON string. */
    input: text("input"),
    /** ok | error */
    outcome: text("outcome").notNull().default("ok"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    httpStatus: int("http_status"),
    durationMs: int("duration_ms"),
    userAgent: text("user_agent"),
    country: text("country"),
    /** Which product made the call, from the registry in agent-identity.ts: `claude-code`, `cursor`, `script`... */
    agentId: text("agent_id"),
    agentVendor: text("agent_vendor"),
    /** Product and version, e.g. "Claude Code 2.0.14". */
    agentLabel: text("agent_label"),
    /** verified | declared | guessed */
    agentConfidence: text("agent_confidence"),
    /** JSON array of the signals that matched, e.g. ["User-Agent","MCP clientInfo"]. */
    agentSignals: text("agent_signals"),
  },
  (t) => [uniqueIndex("activity_log_id_idx").on(t.id), index("activity_log_user_idx").on(t.userId, t.seq)]
)

export type User = typeof users.$inferSelect
export type Session = typeof sessions.$inferSelect
export type Address = typeof addresses.$inferSelect
export type PaymentMethod = typeof paymentMethods.$inferSelect
export type Order = typeof orders.$inferSelect
export type OrderItem = typeof orderItems.$inferSelect

export const visitLog = sqliteTable(
  "visit_log",
  {
    seq: int("seq").primaryKey({ autoIncrement: true }),
    createdAt: ts("created_at"),
    visitor: text("visitor").notNull(),
    userId: text("user_id"),
    channel: text("channel").notNull(),
    method: text("method").notNull(),
    path: text("path").notNull(),
    detail: text("detail"),
    status: int("status").notNull(),
    durationMs: int("duration_ms"),
    isAgent: int("is_agent", { mode: "boolean" }).notNull(),
    agentId: text("agent_id"),
    agentLabel: text("agent_label"),
    agentConfidence: text("agent_confidence"),
    userAgent: text("user_agent"),
    country: text("country"),
    referer: text("referer"),
  },
  (t) => [index("visit_log_visitor_idx").on(t.visitor, t.seq), index("visit_log_created_idx").on(t.createdAt)]
)

export type Visit = typeof visitLog.$inferSelect
