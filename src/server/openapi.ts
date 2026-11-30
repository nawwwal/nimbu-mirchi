/** OpenAPI 3.1 description of the Nimbu Mirchi REST API. Served at /openapi.json. */

type Obj = Record<string, unknown>

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
const jsonContent = (schema: Obj) => ({ "application/json": { schema } })
const body = (schema: Obj, description?: string) => ({
  required: true,
  description,
  content: jsonContent(schema),
})
const res = (description: string, schema?: Obj) => ({
  description,
  ...(schema ? { content: jsonContent(schema) } : {}),
})
const err = (description: string) => res(description, ref("Error"))
const param = (name: string, description: string, where: "path" | "query" = "path", schema: Obj = { type: "string" }) => ({
  name,
  in: where,
  required: where === "path",
  description,
  schema,
})
const list = (item: Obj) => ({
  type: "object",
  required: ["items"],
  properties: { items: { type: "array", items: item } },
})

const auth = [{ bearerKey: [] }, { sessionCookie: [] }]
const sessionOnly = [{ sessionCookie: [] }]
const e401 = err("Not signed in, or the API key is invalid or revoked.")

export function buildOpenApi(origin: string): Obj {
  const money = { type: "integer", description: "Indian rupees in paise. 149900 means ₹1,499." }
  return {
    openapi: "3.1.0",
    info: {
      title: "Nimbu Mirchi Shop API",
      version: "1.0.0",
      description: [
        "Browse the Nimbu Mirchi homeware catalogue, build a cart, check out and manage orders over plain JSON.",
        "",
        "**Money** is always an integer number of paise (₹1 = 100 paise). **Errors** always look like `{ \"error\": { \"code\", \"message\" } }`; the message is written for the customer and is safe to relay.",
        "",
        "**Authentication.** Catalogue endpoints are public. Everything about a person (orders, wallet, addresses, checkout) needs either an API key (`Authorization: Bearer pk_live_...`, created by the account owner under Account > Agents & API keys) or a signed-in browser session cookie. A guest can fill a cart; the `pb_cart` cookie keeps it and it is merged into the account cart on sign-in.",
        "",
        "**Paying as an agent.** Orders placed with an API key are paid from the owner's Mirchi wallet (`payment: { \"type\": \"wallet\" }`). The owner can set a per-order and a monthly spending limit for each key; an order over a limit is refused with `limit_exceeded` (403) and the message names the limit.",
        "",
        "**Asking the owner to pay.** When the wallet is short or an order is over a limit, `POST /api/v1/payment-links` freezes the cart, address and shipping into a link (`/pay/{id}`) the owner opens signed in and pays with a card or the wallet, or declines. `GET /api/v1/payment-links/{id}/wait` long-polls (up to 30 seconds) and returns the moment it is resolved; `GET /api/v1/events` lists `payment_link.*` and `order.*` events with a cursor; an optional `callbackUrl` gets one signed Standard Webhooks POST when the link is resolved. Links expire after 30 minutes.",
        "",
        "**Typical flow:** search products, `POST /api/v1/cart/items`, `POST /api/v1/checkout/quote` to see shipping and tax, then `POST /api/v1/checkout`.",
        "",
        "**Order lifecycle:** paid, processing (after 2 minutes), shipped (10 minutes), delivered (30 minutes). An order can be cancelled while it is paid or processing; once shipped, request a refund for an item instead.",
      ].join("\n"),
    },
    servers: [{ url: origin }],
    tags: [
      { name: "Catalogue", description: "Public product and category data with live availability." },
      { name: "Cart", description: "The cart for the signed-in customer, or the guest cart held in the `pb_cart` cookie." },
      { name: "Checkout", description: "Quote and place orders." },
      { name: "Orders", description: "Order history, cancellation and refund requests." },
      { name: "Wallet", description: "Store balance used to pay for orders without entering a card." },
      { name: "Payment links", description: "Ask the account owner to pay for a bag, and find out when they do." },
      { name: "Events", description: "The account's event log (payment links and orders), read with a cursor." },
      { name: "Activity", description: "A timeline of what agents, API keys and the owner did on the account." },
      { name: "Account", description: "Profile, saved addresses and cards." },
      { name: "Sign in", description: "Browser-style sign-in that sets session cookies." },
      { name: "Agents", description: "API keys and connected agents. Browser session only." },
    ],
    components: {
      securitySchemes: {
        bearerKey: {
          type: "http",
          scheme: "bearer",
          description: "An API key such as `pk_live_...`. Send as `Authorization: Bearer <key>`.",
        },
        sessionCookie: { type: "apiKey", in: "cookie", name: "pb_session", description: "Session cookie set by sign-in." },
      },
      schemas: {
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: {
                  type: "string",
                  enum: [
                    "invalid_request",
                    "unauthorized",
                    "two_factor_required",
                    "forbidden",
                    "not_found",
                    "conflict",
                    "out_of_stock",
                    "payment_declined",
                    "insufficient_funds",
                    "limit_exceeded",
                    "locked",
                    "internal_error",
                  ],
                },
                message: { type: "string" },
                issues: { type: "array", description: "Present on validation failures (400).", items: { type: "object" } },
              },
            },
          },
        },
        ProductSummary: {
          type: "object",
          properties: {
            slug: { type: "string" },
            name: { type: "string" },
            category: { type: "string", enum: ["tableware", "kitchen", "living", "bed-bath", "lighting", "outdoor"] },
            tagline: { type: "string" },
            price: { ...money, description: "Lowest variant price in paise." },
            compareAtPrice: { ...money, description: "Previous price when on sale." },
            image: { type: "string" },
            rating: { type: "number" },
            reviewCount: { type: "integer" },
            tags: { type: "array", items: { type: "string" } },
            options: {
              type: "array",
              items: {
                type: "object",
                properties: { name: { type: "string" }, values: { type: "array", items: { type: "string" } } },
              },
            },
            isNew: { type: "boolean" },
            featured: { type: "boolean" },
            inStock: { type: "boolean", description: "True when at least one variant can be bought right now." },
            url: { type: "string", description: "Page on the website." },
          },
        },
        Variant: {
          type: "object",
          properties: {
            sku: { type: "string", description: "Use this to add the item to a cart." },
            options: { type: "object", additionalProperties: { type: "string" }, description: "e.g. { \"Colour\": \"Blue\", \"Size\": \"M\" }" },
            price: money,
            available: { type: "integer", description: "Units that can be bought right now." },
            inStock: { type: "boolean" },
          },
        },
        Product: {
          allOf: [
            ref("ProductSummary"),
            {
              type: "object",
              properties: {
                description: { type: "string" },
                details: { type: "array", items: { type: "string" } },
                care: { type: "string" },
                variants: { type: "array", items: ref("Variant") },
                reviews: { type: "array", items: { type: "object" } },
              },
            },
          ],
        },
        CartLine: {
          type: "object",
          properties: {
            sku: { type: "string" },
            productSlug: { type: "string" },
            name: { type: "string" },
            options: { type: "object", additionalProperties: { type: "string" } },
            unitPrice: money,
            qty: { type: "integer" },
            lineTotal: money,
            image: { type: "string" },
            available: { type: "integer" },
            inStock: { type: "boolean" },
            issue: { type: ["string", "null"], description: "Set when the line can't be fulfilled as-is, e.g. \"Only 2 left\". Checkout fails until it is fixed." },
          },
        },
        Cart: {
          type: "object",
          properties: {
            cartId: { type: ["string", "null"] },
            lines: { type: "array", items: ref("CartLine") },
            itemCount: { type: "integer" },
            subtotal: money,
            hasIssues: { type: "boolean" },
          },
        },
        ShippingOption: {
          type: "object",
          properties: {
            id: { type: "string", enum: ["standard", "express"] },
            label: { type: "string" },
            description: { type: "string" },
            cost: money,
            tax: money,
            total: { ...money, description: "Subtotal + shipping + tax." },
          },
        },
        Quote: {
          type: "object",
          properties: {
            lines: { type: "array", items: ref("CartLine") },
            itemCount: { type: "integer" },
            subtotal: money,
            hasIssues: { type: "boolean" },
            shippingOptions: { type: "array", items: ref("ShippingOption") },
            selected: { anyOf: [ref("ShippingOption"), { type: "null" }], description: "The option matching `shippingMethod` when you sent one." },
            freeShippingThreshold: money,
            amountToFreeShipping: money,
            taxRate: { type: "number", description: "GST rate already included in prices: 0.18." },
          },
        },
        Address: {
          type: "object",
          required: ["fullName", "line1", "city", "region", "postalCode"],
          properties: {
            id: { type: "string" },
            fullName: { type: "string" },
            line1: { type: "string" },
            line2: { type: ["string", "null"] },
            city: { type: "string" },
            region: { type: "string", description: "State or region, e.g. OR." },
            postalCode: { type: "string" },
            country: { type: "string", description: "Two-letter code. Defaults to IN.", default: "IN" },
            phone: { type: ["string", "null"] },
            isDefault: { type: "boolean" },
          },
        },
        Card: {
          type: "object",
          required: ["number", "expMonth", "expYear", "cvc"],
          properties: {
            number: { type: "string", description: "Card number. Spaces are fine." },
            expMonth: { type: "integer", minimum: 1, maximum: 12 },
            expYear: { type: "integer", description: "Four digits, e.g. 2030." },
            cvc: { type: "string", description: "Three digits." },
            save: { type: "boolean", description: "Keep the card (brand, last four, expiry only) for next time." },
          },
        },
        Payment: {
          description: "How to pay. Agents (API keys) must use the wallet.",
          oneOf: [
            { type: "object", required: ["type"], properties: { type: { const: "wallet" } } },
            { type: "object", required: ["type", "card"], properties: { type: { const: "card" }, card: ref("Card") } },
            { type: "object", required: ["type", "paymentMethodId"], properties: { type: { const: "card" }, paymentMethodId: { type: "string" } } },
          ],
        },
        OrderItem: {
          type: "object",
          properties: {
            sku: { type: "string" },
            productSlug: { type: "string" },
            name: { type: "string" },
            options: { type: "object", additionalProperties: { type: "string" } },
            unitPrice: money,
            qty: { type: "integer" },
            lineTotal: money,
            image: { type: "string" },
          },
        },
        Order: {
          type: "object",
          properties: {
            number: { type: "string", description: "e.g. NM-48213" },
            status: { type: "string", enum: ["paid", "processing", "shipped", "delivered", "cancelled", "refunded"] },
            createdAt: { type: "string", format: "date-time" },
            updatedAt: { type: "string", format: "date-time" },
            items: { type: "array", items: ref("OrderItem") },
            itemCount: { type: "integer" },
            subtotal: money,
            shippingMethod: { type: "object", properties: { id: { type: "string" }, label: { type: "string" } } },
            shippingCost: money,
            tax: money,
            total: money,
            paidWith: { type: "string", enum: ["card", "wallet"] },
            payment: { type: "string", description: "Human-readable, e.g. \"Visa •••• 4242\" or \"Mirchi wallet\"." },
            placedVia: { type: "string", enum: ["web", "api", "mcp", "webmcp"] },
            clientName: { type: ["string", "null"], description: "Name of the agent or API key that placed the order." },
            shippingAddress: ref("Address"),
            refundedTo: { type: ["string", "null"], description: "Where a cancelled order's money went." },
            refundRequests: { type: "array", items: { type: "object" } },
            canCancel: { type: "boolean" },
            canRequestRefund: { type: "boolean" },
            url: { type: "string" },
          },
        },
        PaymentLink: {
          type: "object",
          properties: {
            id: { type: "string", description: "e.g. pl_4dQ2..." },
            status: { type: "string", enum: ["open", "paid", "declined", "cancelled", "expired"] },
            url: { type: "string", format: "uri", description: "The page the account owner pays on. Share it with them." },
            createdAt: { type: "string", format: "date-time" },
            expiresAt: { type: "string", format: "date-time", description: "30 minutes after creation." },
            resolvedAt: { type: ["string", "null"], format: "date-time" },
            createdVia: { type: "string", enum: ["web", "api", "mcp", "webmcp"] },
            agent: { type: ["string", "null"], description: "Name of the agent or API key that asked." },
            note: { type: ["string", "null"] },
            lines: { type: "array", items: ref("OrderItem") },
            itemCount: { type: "integer" },
            subtotal: money,
            shippingMethod: { type: "object", properties: { id: { type: "string" }, label: { type: "string" } } },
            shippingCost: money,
            tax: money,
            total: money,
            currency: { type: "string", const: "INR" },
            shippingAddress: ref("Address"),
            orderNumber: { type: ["string", "null"], description: "Set once paid." },
            orderUrl: { type: ["string", "null"], format: "uri" },
            hasCallback: { type: "boolean" },
          },
        },
        Event: {
          type: "object",
          properties: {
            id: { type: "string", description: "Stable event id (evt_...), for de-duplication." },
            type: {
              type: "string",
              enum: ["payment_link.created", "payment_link.paid", "payment_link.declined", "payment_link.cancelled", "payment_link.expired", "order.created", "order.status_changed"],
            },
            subject: { type: "string", description: "Payment link id or order number the event is about." },
            data: { type: "object", description: "Minimal payload: ids, status, amounts in paise. Fetch the object for details." },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        Wallet: {
          type: "object",
          properties: {
            balance: money,
            topupMin: money,
            topupMax: money,
            transactions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  id: { type: "string" },
                  type: { type: "string", enum: ["topup", "purchase", "refund"] },
                  amount: { type: "integer", description: "Signed paise: negative when money leaves the wallet." },
                  balanceAfter: money,
                  description: { type: "string" },
                  clientName: { type: ["string", "null"], description: "The agent that made the purchase, when one did." },
                  orderNumber: { type: ["string", "null"] },
                  createdAt: { type: "string", format: "date-time" },
                },
              },
            },
          },
        },
        User: {
          type: "object",
          properties: {
            id: { type: "string" },
            email: { type: "string" },
            name: { type: "string" },
            firstName: { type: "string" },
            totpEnabled: { type: "boolean" },
            createdAt: { type: "string", format: "date-time" },
          },
        },
        ApiKey: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            prefix: { type: "string" },
            scopes: { type: "array", items: { type: "string", enum: ["read", "purchase"] } },
            createdAt: { type: "string", format: "date-time" },
            lastUsedAt: { type: ["string", "null"], format: "date-time" },
            revokedAt: { type: ["string", "null"], format: "date-time" },
          },
        },
        Agent: {
          type: "object",
          properties: {
            id: { type: "string" },
            kind: { type: "string", enum: ["api_key", "oauth"] },
            clientId: { type: "string" },
            name: { type: "string" },
            perOrderLimit: { type: ["integer", "null"], description: "Paise. Null means no per-order limit." },
            monthlyLimit: { type: ["integer", "null"], description: "Paise per calendar month (UTC). Null means no monthly limit." },
            enabled: { type: "boolean" },
            spentThisMonth: money,
            connectedAt: { type: "string", format: "date-time" },
            lastUsedAt: { type: ["string", "null"], format: "date-time" },
          },
        },
      },
    },
    paths: {
      "/api/v1/products": {
        get: {
          tags: ["Catalogue"],
          operationId: "searchProducts",
          summary: "Search and list products",
          description: "Public. Returns product summaries with live availability. Combine filters freely. Prices are in paise.",
          parameters: [
            param("q", "Free-text search over name, tagline, description, tags and option values, e.g. `blue mug`.", "query"),
            param("category", "Category slug from /api/v1/categories.", "query", { type: "string", enum: ["tableware", "kitchen", "living", "bed-bath", "lighting", "outdoor"] }),
            param("sort", "Sort order. Default is featured first.", "query", { type: "string", enum: ["featured", "price-asc", "price-desc", "rating", "new"] }),
            param("max_price", "Only products whose lowest price is at most this many paise.", "query", { type: "integer" }),
            param("in_stock", "When true, only products with at least one variant available right now.", "query", { type: "boolean" }),
            param("limit", "Page size, 1 to 100 (default 100).", "query", { type: "integer" }),
            param("offset", "Items to skip.", "query", { type: "integer" }),
          ],
          responses: {
            "200": res("Matching products.", { type: "object", properties: { total: { type: "integer" }, items: { type: "array", items: ref("ProductSummary") } } }),
            "400": err("A query parameter was invalid."),
          },
        },
      },
      "/api/v1/products/{slug}": {
        get: {
          tags: ["Catalogue"],
          operationId: "getProduct",
          summary: "Get one product with its variants",
          description: "Public. Each variant has a `sku` (what you add to a cart), its options, price and how many are available.",
          parameters: [param("slug", "Product slug, e.g. `nimbu-mirchi-door-charm`.")],
          responses: { "200": res("The product.", ref("Product")), "404": err("No such product.") },
        },
      },
      "/api/v1/categories": {
        get: {
          tags: ["Catalogue"],
          operationId: "listCategories",
          summary: "List categories",
          description: "Public.",
          responses: { "200": res("Categories.", list({ type: "object" })) },
        },
      },
      "/api/v1/cart": {
        get: {
          tags: ["Cart"],
          operationId: "getCart",
          summary: "View the cart",
          description: "Returns lines with current price and availability. Works for guests (cookie) and signed-in customers.",
          responses: { "200": res("The cart.", ref("Cart")) },
        },
        delete: {
          tags: ["Cart"],
          operationId: "clearCart",
          summary: "Empty the cart",
          responses: { "200": res("The now-empty cart.", ref("Cart")) },
        },
      },
      "/api/v1/cart/items": {
        post: {
          tags: ["Cart"],
          operationId: "addCartItem",
          summary: "Add an item to the cart",
          description: "Adds `qty` of a variant. If it's already in the cart the quantities add up. Fails with 409 `out_of_stock` when there aren't enough.",
          requestBody: body({
            type: "object",
            required: ["sku"],
            properties: { sku: { type: "string" }, qty: { type: "integer", minimum: 1, maximum: 20, default: 1 } },
          }),
          responses: { "201": res("The updated cart.", ref("Cart")), "404": err("Unknown SKU."), "409": err("Not enough stock.") },
        },
      },
      "/api/v1/cart/items/{sku}": {
        patch: {
          tags: ["Cart"],
          operationId: "setCartItemQuantity",
          summary: "Change a line's quantity",
          description: "Sets the quantity. 0 removes the line.",
          parameters: [param("sku", "Variant SKU.")],
          requestBody: body({ type: "object", required: ["qty"], properties: { qty: { type: "integer", minimum: 0, maximum: 20 } } }),
          responses: { "200": res("The updated cart.", ref("Cart")), "404": err("That item isn't in the cart."), "409": err("Not enough stock.") },
        },
        delete: {
          tags: ["Cart"],
          operationId: "removeCartItem",
          summary: "Remove a line from the cart",
          parameters: [param("sku", "Variant SKU.")],
          responses: { "200": res("The updated cart.", ref("Cart")) },
        },
      },
      "/api/v1/checkout/quote": {
        post: {
          tags: ["Checkout"],
          operationId: "quoteCheckout",
          summary: "Itemised quote for the cart",
          description: "Shows subtotal, each shipping option with its cost and the GST already included in prices, and the total. Standard shipping is ₹99 and free on subtotals of ₹1,499 or more; express is ₹249. Send `shippingMethod` to also get `selected`.",
          requestBody: { required: false, content: jsonContent({ type: "object", properties: { shippingMethod: { type: "string", enum: ["standard", "express"] } } }) },
          responses: { "200": res("The quote.", ref("Quote")) },
        },
      },
      "/api/v1/checkout": {
        post: {
          tags: ["Checkout"],
          operationId: "placeOrder",
          summary: "Place an order from the cart",
          description:
            "Places the signed-in customer's cart as an order. Choose a saved address (`addressId`) or give a new one. Pay with the wallet, a new card, or a saved card. Agents using an API key must pay with the wallet, and the owner's per-order and monthly limits for that key apply.\n\nPossible failures: 402 `payment_declined` (message says why, e.g. \"Your card was declined.\"), 402 `insufficient_funds` (wallet balance too low), 403 `limit_exceeded` (agent spending limit; message names the limit), 409 `out_of_stock`.",
          security: auth,
          requestBody: body({
            type: "object",
            required: ["address", "shippingMethod", "payment"],
            properties: {
              address: {
                oneOf: [
                  { type: "object", required: ["addressId"], properties: { addressId: { type: "string" } } },
                  { type: "object", required: ["address"], properties: { address: ref("Address"), save: { type: "boolean", description: "Save this address to the account." } } },
                ],
              },
              shippingMethod: { type: "string", enum: ["standard", "express"] },
              payment: ref("Payment"),
            },
          }),
          responses: {
            "201": res("The order that was placed.", ref("Order")),
            "400": err("Empty cart or invalid input."),
            "401": e401,
            "402": err("Payment declined or wallet balance too low."),
            "403": err("An agent spending limit would be exceeded, or the key has no purchase access."),
            "409": err("An item went out of stock."),
          },
        },
      },
      "/api/v1/orders": {
        get: {
          tags: ["Orders"],
          operationId: "listOrders",
          summary: "List your orders, newest first",
          security: auth,
          parameters: [param("limit", "Page size, up to 100.", "query", { type: "integer" }), param("offset", "Items to skip.", "query", { type: "integer" })],
          responses: { "200": res("Orders.", list(ref("Order"))), "401": e401 },
        },
      },
      "/api/v1/orders/{number}": {
        get: {
          tags: ["Orders"],
          operationId: "getOrder",
          summary: "Get one order",
          description: "Only orders belonging to the signed-in customer are visible. Status advances automatically as the order is prepared and delivered.",
          security: auth,
          parameters: [param("number", "Order number, e.g. NM-48213.")],
          responses: { "200": res("The order.", ref("Order")), "401": e401, "404": err("No such order on this account.") },
        },
      },
      "/api/v1/orders/{number}/cancel": {
        post: {
          tags: ["Orders"],
          operationId: "cancelOrder",
          summary: "Cancel an order that hasn't shipped",
          description: "Allowed while the status is `paid` or `processing`. Wallet payments are credited back to the wallet immediately; card payments are marked as refunded to the original card (`refundedTo`).",
          security: auth,
          parameters: [param("number", "Order number.")],
          responses: { "200": res("The cancelled order.", ref("Order")), "401": e401, "404": err("No such order."), "409": err("The order has already shipped or was cancelled.") },
        },
      },
      "/api/v1/orders/{number}/refund-request": {
        post: {
          tags: ["Orders"],
          operationId: "requestRefund",
          summary: "Ask for a refund on an item",
          description: "For orders that are `shipped` or `delivered`. One request per item.",
          security: auth,
          parameters: [param("number", "Order number.")],
          requestBody: body({
            type: "object",
            required: ["sku", "reason"],
            properties: { sku: { type: "string" }, reason: { type: "string", minLength: 3, maxLength: 1000 } },
          }),
          responses: { "201": res("The order with the request attached.", ref("Order")), "401": e401, "404": err("No such order or item."), "409": err("Order hasn't shipped, or a request already exists.") },
        },
      },
      "/api/v1/payment-links": {
        get: {
          tags: ["Payment links"],
          operationId: "listPaymentLinks",
          summary: "List payment links",
          security: auth,
          parameters: [
            param("status", "Only links with this status.", "query", { type: "string", enum: ["open", "paid", "declined", "cancelled", "expired"] }),
            param("limit", "Default 20, at most 100.", "query", { type: "integer" }),
          ],
          responses: { "200": res("Newest first.", list(ref("PaymentLink"))), "401": e401 },
        },
        post: {
          tags: ["Payment links"],
          operationId: "createPaymentLink",
          summary: "Ask the account owner to pay for the cart",
          description:
            "Freezes the current cart, a delivery address and a shipping method into a payment link. Share `url` with the account owner; they pay with a card or their wallet while signed in, or decline. Spending limits for the key do not apply, because the owner pays. The cart is not changed until it is paid (the paid items are then removed). Expires after 30 minutes. With `callbackUrl` (https, publicly reachable) you get one POST when the link is resolved, signed with Standard Webhooks headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`) and a body `{ type, timestamp, data }`; `callbackSecret` (`whsec_...`) is generated when omitted and returned once. Needs an API key with purchase access.",
          security: auth,
          requestBody: body({
            type: "object",
            required: ["address", "shippingMethod"],
            properties: {
              address: { oneOf: [{ type: "object", required: ["addressId"], properties: { addressId: { type: "string" } } }, { type: "object", required: ["address"], properties: { address: ref("Address") } }] },
              shippingMethod: { type: "string", enum: ["standard", "express"] },
              note: { type: "string", maxLength: 500, description: "Shown to the owner on the payment page." },
              callbackUrl: { type: "string", format: "uri", description: "https URL to POST to when the link is paid, declined, cancelled or expires. `callback_url` is accepted too." },
              callbackSecret: { type: "string", description: "Standard Webhooks secret (whsec_ + base64 of 24 to 64 bytes). `callback_secret` is accepted too." },
            },
          }),
          responses: {
            "201": res("The open payment link. Includes `callbackSecret` once when a callback was requested.", ref("PaymentLink")),
            "400": err("Empty cart, bad address or callback URL."),
            "401": e401,
            "403": err("The API key can only read."),
            "409": err("Out of stock, or too many open links."),
          },
        },
      },
      "/api/v1/payment-links/{id}": {
        get: {
          tags: ["Payment links"],
          operationId: "getPaymentLink",
          summary: "Get a payment link",
          security: auth,
          parameters: [param("id", "Payment link id.")],
          responses: { "200": res("The link.", ref("PaymentLink")), "401": e401, "404": err("No such link on this account.") },
        },
      },
      "/api/v1/payment-links/{id}/cancel": {
        post: {
          tags: ["Payment links"],
          operationId: "cancelPaymentLink",
          summary: "Withdraw an open payment link",
          description: "An API key can only cancel links it created.",
          security: auth,
          parameters: [param("id", "Payment link id.")],
          responses: { "200": res("The cancelled link.", ref("PaymentLink")), "401": e401, "403": err("Created by another agent."), "404": err("No such link."), "409": err("Already paid, declined, cancelled or expired.") },
        },
      },
      "/api/v1/payment-links/{id}/wait": {
        get: {
          tags: ["Payment links"],
          operationId: "waitForPayment",
          summary: "Wait for the owner to pay (long-poll)",
          description: "Holds the request until the link leaves `open` (checked every second) or `timeout` seconds pass, then returns it. When paid, `order` is the order that was placed. If `timedOut` is true, call again.",
          security: auth,
          parameters: [param("id", "Payment link id."), param("timeout", "Seconds to wait, default 25, at most 30.", "query", { type: "integer", minimum: 0, maximum: 30 })],
          responses: {
            "200": res("The link, as soon as it is resolved or the timeout passes.", {
              allOf: [ref("PaymentLink"), { type: "object", properties: { timedOut: { type: "boolean" }, order: { anyOf: [ref("Order"), { type: "null" }] } } }],
            }),
            "401": e401,
            "404": err("No such link."),
          },
        },
      },
      "/api/v1/events": {
        get: {
          tags: ["Events"],
          operationId: "listEvents",
          summary: "Read the account's events",
          description: "Events oldest first. Without `cursor` reading starts at the beginning; `cursor=now` returns no events and the current position. Pass the returned `cursor` back to get only newer events. MCP clients can read the same log with the Events extension (`events/poll`).",
          security: auth,
          parameters: [
            param("cursor", "Position to read after, from a previous response, or `now`.", "query"),
            param("type", "Comma-separated event types, e.g. payment_link.paid,order.created.", "query"),
            param("limit", "Default 50, at most 200.", "query", { type: "integer" }),
          ],
          responses: {
            "200": res("A page of events.", { type: "object", properties: { items: { type: "array", items: ref("Event") }, cursor: { type: "string" }, hasMore: { type: "boolean" } } }),
            "400": err("Unknown type or cursor."),
            "401": e401,
          },
        },
      },
      "/api/v1/activity": {
        get: {
          tags: ["Activity"],
          operationId: "listActivity",
          summary: "Read the account's activity timeline",
          description: "Newest first. Everything agents, API keys and the owner did: tool calls, REST calls, Markdown reads, OAuth and sign-in events. Pass the returned `cursor` back as `after` to get only newer rows; `before` pages back in time. Passwords, card numbers, security codes and keys are never recorded, and reading this endpoint is not itself recorded. Needs the `read` scope.",
          security: auth,
          parameters: [
            param("after", "Only rows with a higher `seq` (live polling).", "query", { type: "integer" }),
            param("before", "Only rows with a lower `seq` (older).", "query", { type: "integer" }),
            param("limit", "Default 50, at most 200.", "query", { type: "integer" }),
            param("agent", "An agent's or API key's id, or `you` for the owner.", "query"),
            param("app", "A client product such as `claude-code`, `cursor` or `script`.", "query"),
            param("vendor", "A vendor such as `Anthropic`.", "query"),
            param("channel", "Comma-separated: mcp, api, webmcp, markdown, web, oauth, auth.", "query"),
            param("errors", "`true` for failures only.", "query", { type: "boolean" }),
          ],
          responses: {
            "200": res("A page of activity.", {
              type: "object",
              properties: {
                items: { type: "array", items: { type: "object", properties: { seq: { type: "integer" }, createdAt: { type: "string" }, channel: { type: "string" }, actor: { type: "object" }, action: { type: "string" }, summary: { type: "string" }, input: {}, outcome: { enum: ["ok", "error"] }, errorMessage: { type: ["string", "null"] }, httpStatus: { type: ["integer", "null"] }, durationMs: { type: ["integer", "null"] }, agent: { type: ["object", "null"], description: "Which product made the call and how we know: confidence is verified, declared or guessed." } } } },
                hasMore: { type: "boolean" },
                cursor: { type: "integer", description: "Pass as `after` to get only newer rows." },
              },
            }),
            "401": e401,
            "403": err("The API key lacks the read scope."),
          },
        },
      },
      "/api/v1/wallet": {
        get: {
          tags: ["Wallet"],
          operationId: "getWallet",
          summary: "Wallet balance and recent transactions",
          description: "Purchases made by an agent are labelled with the agent's name in `clientName`.",
          security: auth,
          responses: { "200": res("The wallet.", ref("Wallet")), "401": e401 },
        },
      },
      "/api/v1/wallet/topup": {
        post: {
          tags: ["Wallet"],
          operationId: "topUpWallet",
          summary: "Add funds to the wallet with a card",
          description: "Between ₹100 and ₹50,000 (amounts in paise). Not available to agents: only the account owner funds the wallet.",
          security: auth,
          requestBody: body({
            type: "object",
            required: ["amount", "payment"],
            properties: {
              amount: { type: "integer", minimum: 1000, maximum: 100000 },
              payment: {
                oneOf: [
                  { type: "object", required: ["type", "card"], properties: { type: { const: "card" }, card: ref("Card") } },
                  { type: "object", required: ["type", "paymentMethodId"], properties: { type: { const: "card" }, paymentMethodId: { type: "string" } } },
                ],
              },
            },
          }),
          responses: { "201": res("The updated wallet.", ref("Wallet")), "400": err("Amount out of range."), "401": e401, "402": err("Card declined."), "403": err("Agents can't add funds.") },
        },
      },
      "/api/v1/addresses": {
        get: { tags: ["Account"], operationId: "listAddresses", summary: "List saved shipping addresses", security: auth, responses: { "200": res("Addresses.", list(ref("Address"))), "401": e401 } },
        post: {
          tags: ["Account"],
          operationId: "addAddress",
          summary: "Save a shipping address",
          security: auth,
          requestBody: body(ref("Address")),
          responses: { "201": res("The saved address.", ref("Address")), "400": err("Invalid address."), "401": e401 },
        },
      },
      "/api/v1/addresses/{id}": {
        patch: {
          tags: ["Account"],
          operationId: "setDefaultAddress",
          summary: "Make an address the default",
          security: auth,
          parameters: [param("id", "Address id.")],
          requestBody: body({ type: "object", required: ["isDefault"], properties: { isDefault: { const: true } } }),
          responses: { "200": res("All addresses.", list(ref("Address"))), "404": err("No such address.") },
        },
        delete: {
          tags: ["Account"],
          operationId: "deleteAddress",
          summary: "Delete a saved address",
          security: auth,
          parameters: [param("id", "Address id.")],
          responses: { "200": res("Deleted."), "404": err("No such address.") },
        },
      },
      "/api/v1/payment-methods": {
        get: {
          tags: ["Account"],
          operationId: "listPaymentMethods",
          summary: "List saved cards",
          description: "Only brand, last four digits and expiry are ever stored.",
          security: auth,
          responses: { "200": res("Saved cards.", list({ type: "object" })), "401": e401 },
        },
      },
      "/api/v1/me": {
        get: {
          tags: ["Account"],
          operationId: "getMe",
          summary: "Who am I?",
          description: "Returns the account, wallet balance and cart size, and whether you're authenticated with an API key or a session.",
          security: auth,
          responses: { "200": res("The account.", { type: "object", properties: { user: ref("User"), walletBalance: money, cartItemCount: { type: "integer" }, authenticatedAs: { type: "object" } } }), "401": e401 },
        },
      },
      "/api/v1/auth/signup": {
        post: {
          tags: ["Sign in"],
          operationId: "signUp",
          summary: "Create an account",
          description: "Sets the `pb_session` cookie. Any guest cart is merged into the new account.",
          requestBody: body({ type: "object", required: ["name", "email", "password"], properties: { name: { type: "string" }, email: { type: "string", format: "email" }, password: { type: "string", minLength: 8 } } }),
          responses: { "201": res("Signed up.", { type: "object", properties: { user: ref("User") } }), "409": err("Email already registered.") },
        },
      },
      "/api/v1/auth/signin": {
        post: {
          tags: ["Sign in"],
          operationId: "signIn",
          summary: "Sign in with email and password",
          description: "After 5 wrong passwords the account is locked for 5 minutes (423 `locked`). When two-factor authentication is on, the response is `{ \"status\": \"two_factor_required\" }`; finish with /api/v1/auth/verify-2fa.",
          requestBody: body({ type: "object", required: ["email", "password"], properties: { email: { type: "string" }, password: { type: "string" } } }),
          responses: { "200": res("Signed in or second step needed.", { type: "object", properties: { status: { type: "string", enum: ["ok", "two_factor_required"] }, user: ref("User") } }), "401": err("Incorrect email or password."), "423": err("Account locked for a few minutes.") },
        },
      },
      "/api/v1/auth/verify-2fa": {
        post: {
          tags: ["Sign in"],
          operationId: "verifyTwoFactor",
          summary: "Finish sign-in with an authenticator code",
          requestBody: body({ type: "object", required: ["code"], properties: { code: { type: "string", description: "6-digit code." } } }),
          responses: { "200": res("Signed in.", { type: "object", properties: { user: ref("User") } }), "401": err("Wrong code or expired sign-in.") },
        },
      },
      "/api/v1/auth/signout": {
        post: { tags: ["Sign in"], operationId: "signOut", summary: "Sign out", responses: { "200": res("Signed out.") } },
      },
      "/api/v1/me/2fa/setup": {
        post: { tags: ["Sign in"], operationId: "beginTwoFactorSetup", summary: "Start two-factor setup", description: "Returns the secret, an `otpauth://` URL and a QR code SVG data URL.", security: sessionOnly, responses: { "200": res("Setup details.", { type: "object", properties: { secret: { type: "string" }, otpauthUrl: { type: "string" }, qrDataUrl: { type: "string" } } }) } },
      },
      "/api/v1/me/2fa/confirm": {
        post: { tags: ["Sign in"], operationId: "confirmTwoFactor", summary: "Turn on two-factor with a first code", security: sessionOnly, requestBody: body({ type: "object", required: ["code"], properties: { code: { type: "string" } } }), responses: { "200": res("Turned on."), "400": err("Wrong code.") } },
      },
      "/api/v1/me/2fa/disable": {
        post: { tags: ["Sign in"], operationId: "disableTwoFactor", summary: "Turn off two-factor", security: sessionOnly, requestBody: body({ type: "object", required: ["password"], properties: { password: { type: "string" } } }), responses: { "200": res("Turned off."), "401": err("Wrong password.") } },
      },
      "/api/v1/api-keys": {
        get: { tags: ["Agents"], operationId: "listApiKeys", summary: "List API keys", security: sessionOnly, responses: { "200": res("Keys (secrets are never shown again).", list(ref("ApiKey"))) } },
        post: {
          tags: ["Agents"],
          operationId: "createApiKey",
          summary: "Create an API key",
          description: "The full key (`pk_live_` followed by 32 characters) is returned once. The key also appears under connected agents, where spending limits can be set.",
          security: sessionOnly,
          requestBody: body({ type: "object", required: ["name"], properties: { name: { type: "string", maxLength: 80 } } }),
          responses: { "201": res("The new key.", { allOf: [ref("ApiKey"), { type: "object", properties: { key: { type: "string" } } }] }) },
        },
      },
      "/api/v1/api-keys/{id}": {
        delete: { tags: ["Agents"], operationId: "revokeApiKey", summary: "Revoke an API key", security: sessionOnly, parameters: [param("id", "Key id.")], responses: { "200": res("Revoked."), "404": err("No such active key.") } },
      },
      "/api/v1/agents": {
        get: { tags: ["Agents"], operationId: "listAgents", summary: "List connected agents and their spending limits", security: sessionOnly, responses: { "200": res("Agents.", list(ref("Agent"))) } },
      },
      "/api/v1/agents/{id}": {
        patch: {
          tags: ["Agents"],
          operationId: "setAgentLimits",
          summary: "Set an agent's spending limits or pause it",
          description: "Limits are in paise; null removes a limit. `enabled: false` blocks all purchases by the agent.",
          security: sessionOnly,
          parameters: [param("id", "Agent id from /api/v1/agents.")],
          requestBody: body({ type: "object", properties: { perOrderLimit: { type: ["integer", "null"] }, monthlyLimit: { type: ["integer", "null"] }, enabled: { type: "boolean" } } }),
          responses: { "200": res("The agent.", ref("Agent")), "404": err("No such agent.") },
        },
        delete: { tags: ["Agents"], operationId: "disconnectAgent", summary: "Disconnect an agent", description: "Revokes an API key or removes an OAuth connection.", security: sessionOnly, parameters: [param("id", "Agent id.")], responses: { "200": res("Disconnected."), "404": err("No such agent.") } },
      },
    },
  }
}
