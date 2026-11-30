# Server layer (backend contract)

Three doors, one source of truth:

1. **Service layer** `src/server/shop/*.ts` (plain async functions; import from `@/server/shop`). The MCP and WebMCP agents call this directly.
2. **Server functions** `src/server/fns/*.ts` (`createServerFn`, for the React UI).
3. **REST** `/api/v1/*` (route files in `src/routes/api/v1/**`) with the OpenAPI 3.1 document at `/openapi.json` (`src/server/openapi.ts`).

All of it is server-only (`cloudflare:workers`). Money is integer paise (₹1 = 100) everywhere; the code still names those fields `...Cents`. Timestamps in views are ISO strings.

## Errors

Expected failures throw `ShopError(code, message)` (`@/server/shop/errors`). `message` is customer-safe and should be shown or relayed verbatim.

| code | HTTP | meaning |
| --- | --- | --- |
| invalid_request | 400 | bad input (Zod failures also 400 with `issues` in REST) |
| unauthorized | 401 | not signed in / wrong credentials / bad API key |
| two_factor_required | 401 | a TOTP code is needed (`authenticateUser`) |
| payment_declined | 402 | Mirchi Pay declined (message is exact, e.g. "Your card was declined.") |
| insufficient_funds | 402 | wallet balance too low |
| forbidden | 403 | not allowed (API key without purchase scope, agent disabled/disconnected, agent funding wallet, session-only action with an API key) |
| limit_exceeded | 403 | agent spending limit; message names the limit |
| not_found | 404 | |
| conflict | 409 | duplicate / wrong state (cancel after shipped, email taken) |
| out_of_stock | 409 | |
| locked | 423 | 5 wrong passwords, locked 5 minutes |

REST body: `{ "error": { "code", "message", "issues"? } }`. In server functions the thrown error reaches the client as an `Error` whose `message` is the same text (the `code` is not preserved; match on message or use REST if you need codes).

Mirchi Pay cards (any future expiry, any 3-digit CVC): `4242424242424242` Visa ok, `5555555555554444` Mastercard ok, `4000000000000002` "Your card was declined.", `4000000000009995` "Your card has insufficient funds.", any other valid-Luhn number "Your card was declined.", Luhn failure "Your card number is incorrect.", past expiry "Your card has expired.". Only brand, last4, expiry are stored.

## Actor

```ts
type Via = "web" | "api" | "mcp" | "webmcp"
interface Actor { userId: string; via: Via; clientId?: string; clientName?: string; scopes?: string[] }
```

An actor with `via !== "web"` and a `clientId` is an **agent**: it can only pay from the wallet, can't top up the wallet, and `agent_limits` (per-order, monthly, enabled) are enforced at checkout. Set `clientId` to the OAuth client id (MCP) and `clientName` to its display name; they are recorded on the order (`placedVia`, `clientName`) and on wallet transactions. `scopes` is only set for API keys (`read`, `purchase`); omit it for MCP actors.

The OAuth agent must call `upsertAgentClient(userId, clientId, clientName)` on consent (creates the connected-agent row so limits can be set) and may check `isAgentConnected(userId, clientId)` on each request so a disconnect in Account takes effect.

## Service layer (`@/server/shop`)

Catalogue (live availability = catalog stock minus sold):
- `listProducts({ q?, category?, sort?, maxPrice? (paise), inStock?, limit?, offset? }) => { total, items: ProductSummary[] }`
- `getProductDetail(slug) => ProductDetail` (variants have `available`, `inStock`; throws not_found)
- `listCategories()`, `getAvailability(skus: string[]) => Map<sku, number>`

Cart (`CartOwner = { userId?: string | null; guestCartId?: string | null }`; userId wins):
- `getCart(owner) => CartView { cartId, lines: CartLine[], itemCount, subtotal, hasIssues }` (line: `sku, productSlug, name, options, unitPrice, qty, lineTotal, image, available, inStock, issue`)
- `addToCart(owner, sku, qty = 1)`, `updateCartItem(owner, sku, qty)` (0 removes), `removeFromCart(owner, sku)`, `clearCart(owner)` all return `CartView`. For guests the returned `cartId` must be stored in the `pb_cart` cookie.
- `cartCount(owner) => number`, `mergeGuestCart(userId, guestCartId)` (done automatically by sign-in/sign-up when `guestCartId` is passed in meta)

Checkout:
- `getQuote(owner, shippingMethod?: "standard" | "express") => Quote { lines, itemCount, subtotal, hasIssues, shippingOptions[{id,label,description,cost,tax,total}], selected | null, freeShippingThreshold, amountToFreeShipping, taxRate }`. Standard $6 (free at subtotal $120 or more), express $18, tax 8% of subtotal.
- `checkout(actor, input) => OrderView` where
  ```ts
  input = {
    address: { addressId: string } | { address: AddressInput, save?: boolean },
    shippingMethod: "standard" | "express",
    payment: { type: "wallet" }
           | { type: "card", card: { number, expMonth, expYear, cvc, save? } }
           | { type: "card", paymentMethodId: string },
  }
  ```
  Uses the actor's server-side cart. Schema: `checkoutInput` in `schemas.ts`. Decrements stock, clears the cart, writes the wallet transaction (wallet payments).

Orders (owner only): `listOrders(userId, { limit?, offset? })`, `getOrder(userId, number)`, `cancelOrder(actor, number)` (paid/processing; wallet credit or "refunded to card" in `refundedTo`; stock restored), `requestRefund(actor, number, { sku, reason })` (shipped/delivered). `OrderView` has `number, status, createdAt, items[], subtotal, shippingMethod{id,label}, shippingCost, tax, total, paidWith, payment, placedVia, clientName, shippingAddress, refundedTo, refundRequests[], canCancel, canRequestRefund, url`. Status advances by age on read: paid, processing (2 min), shipped (10), delivered (30).

Wallet: `getWallet(userId, limit = 50) => { balance, topupMin, topupMax, transactions[{id,type,amount (signed),balanceAfter,description,clientName,orderNumber,createdAt}] }`, `topUpWallet(actor, amountCents /* 1000..100000 */, { type: "card", card } | { type: "card", paymentMethodId })` (not for agents).

Addresses / cards: `listAddresses(userId)`, `addAddress(userId, input)`, `deleteAddress`, `setDefaultAddress`, `listPaymentMethods(userId)`, `deletePaymentMethod`, `setDefaultPaymentMethod`.

Agents and keys:
- `listAgents(userId) => AgentView[]` (`id, kind: "api_key"|"oauth", clientId, name, perOrderLimit, monthlyLimit (paise|null), enabled, spentThisMonth, connectedAt, lastUsedAt`)
- `upsertAgentClient(userId, clientId, clientName)`, `isAgentConnected(userId, clientId)`, `setAgentLimits(userId, agentId, { perOrderLimit?, monthlyLimit?, enabled? })`, `disconnectAgent(userId, agentId)`
- `createApiKey(userId, name) => { id, name, prefix, scopes, ..., key }` (`key` = `pk_live_` + 32 chars, returned once), `listApiKeys`, `revokeApiKey`, `authenticateApiKey(bearer) => { user, actor } | null`

Auth:
- `signUp({ name, email, password }, meta?)`, `signIn({ email, password }, meta?) => { status: "ok", user, token } | { status: "two_factor_required", token }`, `completeTwoFactor(pendingToken, code, meta?)`, `signOut(token)`, `getSessionUserByToken(token) => SessionUser | null`. `meta = { userAgent?, ip?, guestCartId? }`. Tokens are random and stored hashed (SHA-256) in `sessions`.
- **`authenticateUser(email, password, totp?) => SessionUser`** for the OAuth consent screen: no session is created, lockout rules apply, throws `two_factor_required` when the account has 2FA and no code was given.
- `changePassword(userId, { currentPassword, newPassword }, keepToken?)`, `updateProfile(userId, { name?, email?, currentPassword? })` (email change needs the password), `listSessions(userId, currentToken?)`, `revokeSession(userId, sessionId)`
- 2FA: `beginTotpSetup(userId) => { secret, otpauthUrl, qrDataUrl }` (SVG data URL), `confirmTotp(userId, code)`, `disableTotp(userId, password)`; `totpCode(secret)` is exported for scripts.

`SessionUser = { id, email, name, firstName, totpEnabled, createdAt }`. Passwords: PBKDF2-SHA256, 100k iterations, random salt. Lockout: 5 wrong passwords (or codes) lock the account 5 minutes.

## Request helpers (`@/server/http/request`)

- `getSessionUser(request) => SessionUser | null` (cookie only)
- `getActorFromRequest(request, via = "api") => { user, actor, method: "api_key" | "session" } | null`. Bearer `pk_live_...` first (invalid key throws 401), else the `pb_session` cookie.
- `requireUser(request, via?)` throws 401 when unauthenticated; `requireSessionUser(request, via?)` additionally refuses API keys (keys, agents, 2FA, password).
- `getCartOwner(request, authed?)`, `getSessionToken(request)`, `getGuestCartId(request)`, `getClientMeta(request)`
- Cookies: `@/server/http/cookies` (`COOKIES`, `sessionCookies`, `clearSessionCookies`, `cartCookie`, ...). REST helpers: `@/server/http/api` (`handle`, `ok`, `readBody`, `readQuery`, `cartResponse`).

## Activity log (`@/server/shop/activity`)

`activity_log` (D1) is the per-account timeline behind Account → Activity. It is not `shop_events`.

- Write: `logActivity(entry)` (fire and forget via `waitUntil`; swallows errors), `tracked(opts, fn)` (times `fn`, logs the outcome as "Tried to ... · reason" on failure), `afterResponse(job)`. Channel, user agent and country come from the request's AsyncLocalStorage scope (`runInScope`, set in `src/server.ts`); the request helpers call `noteAuthed` so the scope knows who the caller was.
- Capture points: REST via `beginRestTap`/`finishRestTap` in `src/server.ts` (`src/server/agent/activity.ts`; skips `/api/v1/activity`, `auth`, `api-keys`, `agents`, `me/2fa`), Markdown via `trackMarkdown`, MCP tool calls in `agent/mcp.ts` `register()`, handshake methods in `mcpHandler`, `tasks/*` and `events/*` in `agent/extensions.ts` (empty `events/poll` is not logged), OAuth in `agent/consent.ts` and the provider's `tokenExchangeCallback`, sign-in in `shop/auth.ts`, keys and agents in `shop/agents.ts`, owner actions in `fns/{checkout,wallet,orders,payment-links}.ts`. WebMCP sends `X-Nimbu-Client: webmcp` and `X-Nimbu-Tool`.
- Pure parts (unit tested): `activity-core.ts` (`redact`, `serializeInput`, `matchApiRoute`, `summarize`, `failureReason`) and `agent-identity.ts` (`identifyAgent`, data-driven `AGENTS` registry: add a vendor or your own agent as one entry).
- Read: `listActivity(userId, { after, before, limit, agent, app, vendor, channels, errorsOnly })` returns `{ items (newest first), hasMore, cursor }`; `listActivityActors`, `listActivityApps`.
- `agent_limits.client_info` remembers the MCP `initialize` clientInfo per connected client, because the server is stateless.
- REST `GET /api/v1/activity` (needs the `read` scope for keys); server functions `getActivity`, `getActivityFilters` in `fns/activity.ts`.

## Cookies

| name | HttpOnly | content |
| --- | --- | --- |
| `pb_session` | yes | session token (30 days; 10 minutes while a 2FA code is pending). Secure on https, SameSite=Lax |
| `pb_user` | no | URL-encoded JSON `{ "name", "firstName" }` for the header greeting; set/cleared with the session |
| `pb_cart` | yes | guest cart id; cleared on sign-in/sign-up after the merge |

## Server functions (`@/server/fns/*`)

Call like `await signIn({ data: { email, password } })`; no-input functions take no argument. All except the public ones require a signed-in browser session and throw "Please sign in to continue." otherwise. They always act as `via: "web"`.

- `auth.ts`: `getViewer() => { user: SessionUser | null, cartCount }`, `signUp({name,email,password})`, `signIn({email,password}) => { status: "ok", user } | { status: "two_factor_required" }`, `verifyTwoFactor({code})`, `signOut()`, `changePassword({currentPassword,newPassword})`, `updateProfile({name?,email?,currentPassword?})`, `listSessions()`, `revokeSession({id})`, `beginTwoFactorSetup()`, `confirmTwoFactor({code})`, `disableTwoFactor({password})`, `listApiKeys()`, `createApiKey({name})`, `revokeApiKey({id})`
- `cart.ts` (guest-friendly): `getCart()`, `addToCart({sku,qty})`, `updateCartItem({sku,qty})`, `removeFromCart({sku})`, `clearCart()`
- `checkout.ts`: `getQuote({shippingMethod?})` (guest-friendly), `placeOrder(checkoutInput)`
- `account.ts`: `listAddresses`, `addAddress`, `deleteAddress({id})`, `setDefaultAddress({id})`, `listPaymentMethods`, `deletePaymentMethod({id})`, `setDefaultPaymentMethod({id})`, `listAgents`, `setAgentLimits({id, limits})`, `disconnectAgent({id})`
- `wallet.ts`: `getWallet()`, `topUpWallet({amount, payment})`
- `orders.ts`: `listOrders()`, `getOrder({number})`, `cancelOrder({number})`, `requestRefund({number, sku, reason})`
- `catalog.ts` (public): `searchProducts({q?,category?,sort?,maxPrice?,inStock?,limit?,offset?})`, `getProductDetail({slug})`, `listCategories()`

Server functions are same-origin only (the framework rejects cross-site calls).

## REST `/api/v1`

Public: `GET /products`, `GET /products/{slug}`, `GET /categories`. Cart and quote work for guests (cookie) and users. Everything else needs `Authorization: Bearer pk_live_...` or the session cookie. The full machine-readable description is at `/openapi.json`.

```
GET    /api/v1/products?q&category&sort&max_price_paise&in_stock&limit&offset
GET    /api/v1/products/{slug}
GET    /api/v1/categories
GET    /api/v1/cart                      DELETE /api/v1/cart
POST   /api/v1/cart/items                {sku, qty?}
PATCH  /api/v1/cart/items/{sku}          {qty}      DELETE /api/v1/cart/items/{sku}
POST   /api/v1/checkout/quote            {shippingMethod?}
POST   /api/v1/checkout                  {address, shippingMethod, payment}   -> 201 Order
GET    /api/v1/orders                    GET /api/v1/orders/{number}
POST   /api/v1/orders/{number}/cancel
POST   /api/v1/orders/{number}/refund-request   {sku, reason}
GET    /api/v1/wallet                    POST /api/v1/wallet/topup {amount, payment}
GET|POST /api/v1/addresses               PATCH {isDefault:true} | DELETE /api/v1/addresses/{id}
GET    /api/v1/payment-methods
GET|POST /api/v1/payment-links           {address, shippingMethod, note?, callbackUrl?, callbackSecret?} -> 201
GET    /api/v1/payment-links/{id}        POST /api/v1/payment-links/{id}/cancel
GET    /api/v1/payment-links/{id}/wait?timeout=0..30   (long-poll; {...link, timedOut, order})
GET    /api/v1/events?cursor&type&limit  (cursor absent = from the start, "now" = only new)
GET    /api/v1/me
POST   /api/v1/auth/signup | signin | verify-2fa | signout        (set/clear cookies)
POST   /api/v1/me/2fa/setup | confirm | disable                    (session only)
GET|POST /api/v1/api-keys                DELETE /api/v1/api-keys/{id}   (session only)
GET    /api/v1/agents                    PATCH|DELETE /api/v1/agents/{id}  (session only)
```

Notes: `max_price_paise` is in paise. 201 for creates (`cart/items`, `checkout`, `refund-request`, `wallet/topup`, `addresses`, `api-keys`, `auth/signup`).

## Data

Schema: `src/db/schema.ts`; migrations in `drizzle/` (`pnpm db:generate`, applied locally by `pnpm db:migrate`, which `pnpm dev` runs via `predev`; `pnpm db:migrate:prod` hits the remote database, do not run it without asking). Stock: `stock_adjustments(sku, sold)`; availability is catalog stock minus sold. Tables: activity_log, users, sessions, addresses, payment_methods, carts, cart_items, orders, order_items, wallets, wallet_transactions, api_keys, agent_limits, refund_requests, stock_adjustments, payment_links, shop_events, event_subscriptions.

Payment links (`payment-links.ts`): `createPaymentLink(actor, input)`, `getPaymentLink`, `listPaymentLinks`, `cancelPaymentLink(actor, id)` (creator only), `declinePaymentLink(userId, id)` / `payPaymentLink(userId, id, payment)` (owner, web), `waitForPayment(userId, id, timeoutMs, signal)`. Events (`events.ts`): `recordEvent`, `readEvents`, `afterEvents(userId)` (webhook delivery via `waitUntil`); webhooks in `webhooks.ts`, pure signing / URL policy / cursors in `webhook-core.ts` (unit tests: `pnpm test`).
