/**
 * Tool specs shared by every agent door (MCP at /mcp and /mcp/public, WebMCP in the browser).
 *
 * CLIENT-SAFE: no server imports. Only zod. The handlers live in `tools.ts`, which is server-only.
 * `inputSchema` is plain JSON Schema (draft 2020-12) so the browser can hand it to `navigator.modelContext`.
 */
import { z } from "zod"
import { addressInput, categorySlug, sortKey } from "../shop/schemas"

export type ToolAuth = "public" | "user"

export interface ToolSpec<S extends z.ZodObject = z.ZodObject> {
  name: string
  title: string
  description: string
  /** `public` tools work without signing in; `user` tools act on a connected account. */
  auth: ToolAuth
  /** True when the tool never changes anything. */
  readOnly: boolean
  /** True when the tool spends money or cancels something. */
  destructive?: boolean
  input: S
  /** JSON Schema of `input`. */
  inputSchema: Record<string, unknown>
}

function spec<S extends z.ZodObject>(s: Omit<ToolSpec<S>, "inputSchema">): ToolSpec<S> {
  const json = z.toJSONSchema(s.input, { io: "input", unrepresentable: "any" }) as Record<string, unknown>
  delete json.$schema
  return { ...s, inputSchema: json }
}

const sku = z
  .string()
  .min(1)
  .max(80)
  .describe("Variant SKU from get_product (for example PEB-MUG-BLU). Each colour/size combination has its own SKU.")

const orderNumber = z.string().min(3).max(32).describe("Order number such as NM-12345.")

const noInput = z.object({})

export const searchProducts = spec({
  name: "search_products",
  title: "Search products",
  description:
    "Search the Nimbu Mirchi catalogue of Indian homeware: brass, terracotta, block-print cotton, wood and lighting. Filter by free text, category, maximum price (paise) and availability; sort by featured, price, rating or newest. Returns slug, name, tagline, starting price in paise, rating and stock status for each match. Use get_product with a slug to see variants and SKUs before adding anything to the bag.",
  auth: "public",
  readOnly: true,
  input: z.object({
    query: z.string().max(200).optional().describe("Free-text search, e.g. 'blue mug' or 'linen napkins'."),
    category: categorySlug.optional().describe("Limit to one category slug. Use list_categories to see them."),
    sort: sortKey.optional().describe("featured (default), price-asc, price-desc, rating or new."),
    max_price_paise: z.number().int().positive().optional().describe("Only products starting at or below this price, in paise (₹400 = 40000)."),
    in_stock_only: z.boolean().optional().describe("Hide products that are fully sold out."),
    limit: z.number().int().min(1).max(50).optional().describe("Page size, default 12."),
    offset: z.number().int().min(0).optional().describe("Skip this many results (for paging)."),
  }),
})

export const getProduct = spec({
  name: "get_product",
  title: "Get product details",
  description:
    "Full details for one product: description, materials and dimensions, care, every variant with its SKU, price and units available, and recent customer reviews. You need a variant SKU from here to add an item to the bag.",
  auth: "public",
  readOnly: true,
  input: z.object({ slug: z.string().min(1).max(120).describe("Product slug, e.g. 'nimbu-mirchi-door-charm' (the part after /p/ in the product URL).") }),
})

export const listCategories = spec({
  name: "list_categories",
  title: "List categories",
  description: "The shop's categories with a one-line description and the number of products in each.",
  auth: "public",
  readOnly: true,
  input: noInput,
})

export const getShippingInfo = spec({
  name: "get_shipping_info",
  title: "Shipping, payment and returns",
  description:
    "How delivery, tax, payment and returns work at Nimbu Mirchi: shipping methods and prices, the free-shipping threshold, sales tax, paying from the Mirchi wallet, and the 30-day returns policy. Read this before checking out.",
  auth: "public",
  readOnly: true,
  input: noInput,
})

export const whoami = spec({
  name: "whoami",
  title: "Who am I connected as",
  description:
    "Shows which Nimbu Mirchi account this connection acts for, the agent name it was approved under, the spending limits the account owner set for it (per order and per month, with what has been spent this month) and the current wallet balance.",
  auth: "user",
  readOnly: true,
  input: noInput,
})

export const viewCart = spec({
  name: "view_cart",
  title: "View bag",
  description: "The signed-in customer's shopping bag: each line with SKU, options, quantity, price and any availability problem, plus the subtotal.",
  auth: "user",
  readOnly: true,
  input: noInput,
})

export const addToCart = spec({
  name: "add_to_cart",
  title: "Add to bag",
  description:
    "Add a variant to the customer's bag by SKU (adds to the quantity if it is already there, up to 20 per line and the units in stock). Does not charge anything; use checkout to buy.",
  auth: "user",
  readOnly: false,
  input: z.object({ sku, quantity: z.number().int().min(1).max(20).default(1).describe("How many to add, default 1.") }),
})

export const updateCartItem = spec({
  name: "update_cart_item",
  title: "Change bag quantity",
  description: "Set the quantity of a line already in the bag. A quantity of 0 removes the line.",
  auth: "user",
  readOnly: false,
  input: z.object({ sku, quantity: z.number().int().min(0).max(20).describe("The new quantity (0 removes the line).") }),
})

export const removeFromCart = spec({
  name: "remove_from_cart",
  title: "Remove from bag",
  description: "Remove a line from the bag entirely.",
  auth: "user",
  readOnly: false,
  input: z.object({ sku }),
})

export const getCheckoutQuote = spec({
  name: "get_checkout_quote",
  title: "Get checkout quote",
  description:
    "Price the current bag for each delivery option: subtotal, shipping, sales tax and total for standard and express delivery, how far the bag is from free standard shipping, and any stock problems to fix first. Nothing is charged.",
  auth: "user",
  readOnly: true,
  input: z.object({ shipping_method: z.enum(["standard", "express"]).optional().describe("Highlight one option's total.") }),
})

export const listAddresses = spec({
  name: "list_addresses",
  title: "List saved addresses",
  description: "The customer's saved delivery addresses with their ids. Pass one as address_id to checkout; the default address is marked.",
  auth: "user",
  readOnly: true,
  input: noInput,
})

export const checkout = spec({
  name: "checkout",
  title: "Place order",
  description:
    "Place an order for everything in the bag. Payment is always taken from the customer's Mirchi wallet (agents cannot enter card details or top up the wallet), and the order is subject to the spending limits the account owner set for this connection. Provide either address_id (from list_addresses) or a full address. Check get_checkout_quote and get_wallet first; if the wallet balance is too short or the order is over your limit, use create_payment_link to ask the owner to pay instead. Returns the order number, items, totals and delivery address.",
  auth: "user",
  readOnly: false,
  destructive: true,
  input: z.object({
    address_id: z.string().min(1).optional().describe("A saved address id from list_addresses."),
    address: addressInput.optional().describe("A new delivery address, used when address_id is not given."),
    save_address: z.boolean().optional().describe("Save the new address to the account for next time."),
    shipping_method: z.enum(["standard", "express"]).describe("standard (free over ₹1,499) or express."),
  }),
})

export const getWallet = spec({
  name: "get_wallet",
  title: "Wallet balance and history",
  description:
    "The customer's Mirchi wallet: current balance and the most recent transactions (top-ups, purchases, refunds). Agent purchases show under the connection's name.",
  auth: "user",
  readOnly: true,
  input: z.object({ limit: z.number().int().min(1).max(50).optional().describe("How many transactions, default 10.") }),
})

export const listOrders = spec({
  name: "list_orders",
  title: "List orders",
  description: "The customer's orders, newest first, with number, status, total, date and the channel they were placed through.",
  auth: "user",
  readOnly: true,
  input: z.object({
    limit: z.number().int().min(1).max(50).optional().describe("Default 10."),
    offset: z.number().int().min(0).optional(),
  }),
})

export const getOrder = spec({
  name: "get_order",
  title: "Get order",
  description: "One order in full: items, totals, payment, delivery address, current status and whether it can be cancelled or refunded. Orders move from paid to processing, shipped and delivered over time.",
  auth: "user",
  readOnly: true,
  input: z.object({ order_number: orderNumber }),
})

export const cancelOrder = spec({
  name: "cancel_order",
  title: "Cancel order",
  description:
    "Cancel an order that has not shipped yet (status paid or processing). Stock is released and the money goes back to the Mirchi wallet. Orders that have shipped cannot be cancelled; request a refund instead.",
  auth: "user",
  readOnly: false,
  destructive: true,
  input: z.object({ order_number: orderNumber }),
})

export const requestRefund = spec({
  name: "request_refund",
  title: "Request a refund",
  description:
    "Ask for a refund on one item of an order that has shipped or been delivered (returns are accepted for 30 days). Give the SKU and a short honest reason. The team reviews the request.",
  auth: "user",
  readOnly: false,
  input: z.object({
    order_number: orderNumber,
    sku: z.string().min(1).describe("SKU of the item from get_order."),
    reason: z.string().trim().min(3).max(1000).describe("Why the customer wants a refund."),
  }),
})

const paymentLinkId = z.string().min(4).max(64).describe("Payment link id from create_payment_link (pl_...).")

export const createPaymentLink = spec({
  name: "create_payment_link",
  title: "Ask the owner to pay",
  description:
    "Ask the account owner to pay for the current bag instead of paying from the wallet, for example when the wallet balance is too low or the order is over your spending limit. Snapshots the bag, delivery address and shipping method into a payment link and returns its URL; give the URL to the person. They open it signed in to their account, review the items and pay through Razorpay (UPI, cards, netbanking) or with their wallet, or decline. Links expire after 30 minutes. Then call wait_for_payment to be told the moment they pay (it returns the order). Clients that support the MCP Tasks extension get a task to poll instead. Your spending limits do not apply because the owner is paying.",
  auth: "user",
  readOnly: false,
  input: z.object({
    address_id: z.string().min(1).optional().describe("A saved address id from list_addresses."),
    address: addressInput.optional().describe("A new delivery address, used when address_id is not given."),
    shipping_method: z.enum(["standard", "express"]).describe("standard (free over ₹1,499) or express."),
    note: z.string().trim().max(500).optional().describe("A short note shown to the owner on the payment page, e.g. why you are asking."),
  }),
})

export const getPaymentLink = spec({
  name: "get_payment_link",
  title: "Get payment link",
  description:
    "The current state of a payment link: open (waiting for the owner), paid (with the order number), declined, cancelled or expired, plus its items, totals and expiry.",
  auth: "user",
  readOnly: true,
  input: z.object({ payment_link_id: paymentLinkId }),
})

export const cancelPaymentLink = spec({
  name: "cancel_payment_link",
  title: "Cancel payment link",
  description: "Withdraw a payment link you created that has not been paid yet, for example because the bag changed. The owner can no longer pay it.",
  auth: "user",
  readOnly: false,
  input: z.object({ payment_link_id: paymentLinkId }),
})

export const waitForPayment = spec({
  name: "wait_for_payment",
  title: "Wait for payment",
  description:
    "Wait for the account owner to act on a payment link. Holds for up to timeout_seconds (default 25, at most 30) and returns as soon as the link is paid, declined, cancelled or expired; when paid, the result includes the order. If it returns with the link still open, call it again to keep waiting.",
  auth: "user",
  readOnly: true,
  input: z.object({
    payment_link_id: paymentLinkId,
    timeout_seconds: z.number().int().min(1).max(30).optional().describe("How long to wait, default 25, at most 30."),
  }),
})

/** Tools that work without signing in (served at /mcp/public). */
export const publicToolSpecs = [searchProducts, getProduct, listCategories, getShippingInfo] as const

/** Every tool, in the order they are listed to agents. */
export const toolSpecs = [
  searchProducts,
  getProduct,
  listCategories,
  getShippingInfo,
  whoami,
  viewCart,
  addToCart,
  updateCartItem,
  removeFromCart,
  getCheckoutQuote,
  listAddresses,
  checkout,
  createPaymentLink,
  getPaymentLink,
  cancelPaymentLink,
  waitForPayment,
  getWallet,
  listOrders,
  getOrder,
  cancelOrder,
  requestRefund,
] as const

export type ToolName = (typeof toolSpecs)[number]["name"]
export const toolSpecByName = Object.fromEntries(toolSpecs.map((t) => [t.name, t])) as Record<string, ToolSpec>
