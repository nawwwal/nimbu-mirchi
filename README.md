# Nimbu Mirchi: an Indian homeware store for testing checkouts and AI shoppers

Nimbu Mirchi looks and works like a real Indian homeware shop (kansa thalis,
kulhads, block-print bedsheets, the door charm it is named after), but nothing
is real: no products ship, no money moves, and no email or SMS is ever sent.
The site never says this, on purpose, so people and agents shop it the way
they would shop a real store.

**Live:** https://nimbu-mirchi.aditya-nawal.workers.dev

It is a standing playground for three jobs:

1. **Testing Razorpay Checkout.** "UPI, cards & more" at checkout opens
   Razorpay Checkout in test mode once test keys are added (see below).
2. **A real-looking store URL for onboarding demos**, for when a flow asks
   "what's your website?".
3. **A testing arena for AI shopping agents.** Every visit is logged, signed
   in or not, so we can see what agents looked at, where they got stuck and
   whether checkout worked (see "Agent visit log").

## Credit

Nimbu Mirchi is a re-skin of **Pebble & Co.** by
[Fayaz Ahmed](https://github.com/fayazara), from
[fayazara/agent-playground](https://github.com/fayazara/agent-playground)
(forked at `e0d0b70`), used with his permission. Everything clever about the
agent side (the MCP servers, OAuth with spending limits, WebMCP, Markdown
pages, the wallet, payment links and the activity log) is his work. What
changed here: the Indian catalogue and copy, rupees with GST included,
Indian addresses and PIN codes, the colours, Razorpay test-mode checkout and
the store-wide visit log.

It gives agents every door a modern shop can offer:

| Door | Where | Notes |
| --- | --- | --- |
| HTML storefront | `/` | Real accounts, bag, checkout, orders, account area |
| Markdown | any page with `Accept: text/markdown` or a `.md` suffix (`/p/nimbu-mirchi-door-charm.md`) | `Link: rel="alternate"` + `Vary: Accept` on HTML |
| MCP (OAuth 2.1) | `/mcp` | Streamable HTTP, dynamic client registration, consent screen with spending limits |
| MCP (public) | `/mcp/public` | Read-only catalogue tools, no sign-in |
| WebMCP | in the page | `document.modelContext.registerTool` (falls back to `navigator.modelContext`); same tools as MCP plus `get_current_page` / `navigate`; checkout asks the person to confirm |
| REST | `/api/v1/*`, spec at `/openapi.json` | Session cookie or `Authorization: Bearer pk_live_…` (Account → Agents & API) |
| Discovery | `/llms.txt`, `/llms-full.txt`, `/robots.txt`, `/sitemap.xml`, `/.well-known/api-catalog`, `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource`, `/.well-known/mcp.json` | |

## Payments: Razorpay, test mode only

Every rupee that moves goes through Razorpay in test mode. The store has no
payment processor of its own and keeps no card list.

| Job | Razorpay product | Where |
| --- | --- | --- |
| Pay for the bag | Orders API + Standard Checkout | `/checkout` |
| Add funds to the wallet | Orders API + Standard Checkout | Account → Wallet |
| Owner pays an agent's payment request | Orders API + Standard Checkout | `/pay/<id>` |
| Cancel a paid order, or undo a payment the store couldn't use | Refunds API (normal speed) | server |

Set the test keys (from the Razorpay Dashboard in Test Mode) with:

```bash
./scripts/set-razorpay-test-keys.sh
```

It asks for the Key Id and Key Secret without showing them, refuses anything
that isn't an `rzp_test_` key, writes them to `.dev.vars` for localhost and
sets them as secrets on the live Worker. Add `--local-only` to skip the Worker.
Both are declared in `cloudflare.config.ts`, so `cf deploy` refuses to run
until they are set on the Worker.

Only keys starting with `rzp_test_` are accepted. Until both are set, the
payment tabs say "Card and UPI payments are off: Razorpay test keys are not
set." and the Pay buttons stay disabled. Nothing pretends to succeed. Test
payment details are on Razorpay's own
[test integration page](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps.md#2-test-integration).

How a payment is checked, following Razorpay's
[Standard Checkout best practices](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/best-practices.md):
the server creates a Razorpay order for the exact amount, the browser opens
Checkout with that `order_id`, and the server then verifies the signature
(HMAC-SHA256 of `order_id|payment_id`), fetches the payment, checks the order
and amount, captures it if it is only authorised, and records the payment id
once so it can't be reused. Then it places the order or credits the wallet. If
that fails after payment, the payment is refunded, and if the refund fails too
the error names the payment id.

Not built yet: webhooks (`payment.captured`, `payment.failed`, `order.paid`).
If the browser closes after paying but before the store hears back, the money
is taken and no order is placed. Razorpay refunds uncaptured payments on its
own; a captured one needs a manual refund from the Dashboard.

Payment requests use Checkout rather than Razorpay Payment Links: a Razorpay
link must expire at least 15 minutes out and needs keys to exist, while store
requests expire after 30 minutes, can be paid from the wallet, and must keep
working for agents when no keys are set.

Agents still pay only from the wallet, as in the original.

### Wallet: how agents buy without a human

Each account has a wallet. The owner tops it up through Razorpay, then connects an
agent — via OAuth on `/mcp` or with an API key — and can set a **per-order** and
**monthly** spending limit for it (on the consent screen or in Account → Agents
& API). Agents can only pay from the wallet, can't top it up, and every
purchase is labelled with the agent's name in the order and wallet history.

Orders move from paid → processing (2 min) → shipped (10 min) → delivered
(30 min) on their own, so cancel and refund flows can be tested.

### Payment links: asking the owner to pay

When the wallet is short or an order is over an agent's limit, the agent can
hand the purchase to the account owner. `create_payment_link` (MCP, WebMCP) or
`POST /api/v1/payment-links` freezes the bag, address and shipping method into a
link at `/pay/<id>`. The link expires after 30 minutes. The owner must be signed in to the same
account, sees the agent's name and note, and pays through Razorpay or from the
wallet, or declines.
Agent limits don't apply and the order doesn't count towards the agent's monthly
spend. Pending requests show under Account → Orders and on the overview.
An agent can cancel only its own links.

The agent can learn the outcome in several ways:

| Mechanism | Where | Spec followed |
| --- | --- | --- |
| Long-poll | `wait_for_payment` tool, `GET /api/v1/payment-links/{id}/wait?timeout=25` (max 30 s, checks every second) | — |
| MCP Tasks | `create_payment_link` returns a task when the request declares `io.modelcontextprotocol/tasks`; `tasks/get`, `tasks/update`, `tasks/cancel` | Tasks extension, revision **2026-07-28** (core protocol 2026-07-28) |
| MCP Events | `events/list`, `events/poll`, `events/subscribe` / `events/unsubscribe` (webhooks); no push | Events extension, **Beta (SEP-3415)** |
| REST events | `GET /api/v1/events?cursor=&type=` | — |
| Link callback | optional `callbackUrl` on `POST /api/v1/payment-links`, one signed POST when resolved | Standard Webhooks |

Task outcomes are `completed` (the result is the order), `failed` (JSON-RPC
error -32001 when declined, -32002 when expired) and `cancelled`.

The event types are `payment_link.created|paid|declined|cancelled|expired`,
`order.created` and `order.status_changed`. Webhooks are signed with Standard
Webhooks HMAC-SHA256 (`whsec_` secrets) and must use https. The endpoint must echo a
verification challenge, and private, loopback and link-local targets are refused,
both literal addresses and hosts that resolve to them via DNS. Subscriptions are
leased (`ttlMs`, at most 24 h) and must be renewed. State lives in D1:
`payment_links`, `shop_events`, `event_subscriptions`.

## Activity log

Account → Activity is a live timeline of everything agents and the account owner
do, in order: MCP tool calls and protocol methods (`initialize`, `tools/list`,
`tasks/*`, `events/*`), REST calls made with an API key or session, WebMCP tools,
authenticated Markdown reads, OAuth (consent, token issued or refreshed, agent
paused, limits changed or disconnected), sign-in (including failed attempts, 2FA,
sign-out, API keys) and the owner's own checkout, payments, top-ups and cancels.
Anonymous traffic (`/mcp/public`) and the feed's own polling are not recorded
here; the agent visit log below covers those.

- Stored in D1 `activity_log` (separate from `shop_events`, which stays
  state-changes only). Rows are written in `waitUntil` and never fail a request.
  Kept 30 days, at most 5,000 rows per account, pruned opportunistically.
- Inputs are redacted before storage and cut to 2 KB: passwords, card numbers
  (last 4 only), CVCs, TOTP and OAuth codes, tokens, API keys, webhook secrets and
  cookies are never kept.
- Each row records which product made the call (`agent-identity.ts`: Claude Code,
  Cursor, ChatGPT, a script...) from `X-Agent-Name`, User-Agent, MCP `clientInfo`
  and the OAuth client name, with `verified` / `declared` / `guessed`. Only Cloudflare's
  own bot fields can say `verified`; `Signature-Agent` is not signature-checked, so it
  is `declared`. Send `X-Agent-Name: your-agent/1.0` from your own agents.
- Live: the page polls every 2.5 s with `after=<seq>` and pauses while the tab is hidden.
  `GET /api/v1/activity?after=&before=&agent=&app=&channel=&errors=` (session or key with
  `read`) serves the same data; `/account/activity.md` is the Markdown version.

## Agent visit log

The activity log above only sees signed-in accounts. Most agents that visit a
store never sign in, so Nimbu Mirchi also records **every request** in D1
`visit_log`: pages, Markdown reads, discovery files (`llms.txt`, sitemap,
`.well-known/*`), REST calls, server actions, OAuth and both MCP servers, with
the MCP tool name and arguments for each call.

Each row keeps the time, a visitor id (a hash of IP, user agent and day; the
IP itself is not stored), the account if signed in, channel, method, path,
status, duration, user agent, country, referer and which agent it was
(Claude, ChatGPT, Perplexity, a script...) using the same identification as
the activity log. A request counts as an agent unless it comes from a normal
browser with no agent markers. Rows are kept 30 days.

Read it at **`/visits?key=<VISITS_KEY>`**: visitors from the last 7 days with
their channels, request count, errors and whether a checkout went through.
Open one to see its steps in order, merged with that account's checkout,
payment and wallet actions. "Include people in browsers" shows everyone.
The page is not linked anywhere and is `noindex`; without the key it says the
page isn't available.

```bash
cf workers secrets update VISITS_KEY --worker nimbu-mirchi --type secret_text --text "$(openssl rand -hex 16)"
cf d1 query <database-id> --sql "select created_at, channel, path, detail, status, agent_label from visit_log order by seq desc limit 50"
```

## How it works

Everything is one Cloudflare Worker (`src/server.ts`). Each request goes through
the same pipeline:

```
request
  └─ Worker (src/server.ts)
       ├─ OAuth provider (@cloudflare/workers-oauth-provider)
       │    ├─ /authorize, /token, /register, /.well-known/oauth-*   → OAuth 2.1 + dynamic client registration
       │    └─ /mcp  (bearer token required)                         → authenticated MCP server
       ├─ /mcp/public                                                → read-only MCP server
       ├─ Accept: text/markdown or *.md                              → Markdown version of the page
       ├─ /llms.txt, /sitemap.xml, /.well-known/*                    → discovery documents
       └─ everything else                                            → TanStack Start (SSR pages, /api/v1 REST, server functions)
```

- **One shop core, many doors.** All business logic lives in `src/server/shop/`.
  The web UI, REST API, both MCP servers and WebMCP call the same functions,
  so an order placed by an agent over MCP is the same as one placed by a person
  clicking Pay.
- **Stateless MCP.** MCP uses Streamable HTTP via the Agents SDK's
  `createMcpHandler`, with no Durable Objects. Every request builds a fresh
  server, so all state lives in D1: carts, orders, wallets, payment links,
  MCP tasks, the event log and webhook subscriptions.
- **OAuth for agents.** `/mcp` is wrapped by Cloudflare's Workers OAuth Provider.
  Clients register themselves, the person signs in and approves the agent on a
  consent screen (with spending limits), and grants and tokens are stored in KV.
- **Events and realtime.** Every state change writes a row to the `shop_events`
  log in the same D1 batch. Long-polls and `events/poll` read from that log by
  cursor, and webhook delivery runs in `ctx.waitUntil` after the response so
  the agent's request isn't slowed down.
- **Orders that move on their own.** Order status (paid → processing → shipped
  → delivered) is worked out from the order's age when it's read, so there's no
  cron job to run.

## Stack

| Layer | What |
| --- | --- |
| Runtime | [Cloudflare Workers](https://developers.cloudflare.com/workers/) with Static Assets for images and fonts |
| Database | [Cloudflare D1](https://developers.cloudflare.com/d1/) (SQLite) with [Drizzle ORM](https://orm.drizzle.team) |
| OAuth storage | [Workers KV](https://developers.cloudflare.com/kv/) |
| MCP | [Cloudflare Agents SDK](https://developers.cloudflare.com/agents/) (`createMcpHandler`) and the MCP TypeScript SDK |
| OAuth 2.1 | [`@cloudflare/workers-oauth-provider`](https://github.com/cloudflare/workers-oauth-provider) |
| App framework | [TanStack Start](https://tanstack.com/start) (React 19, SSR, file-based routes, server functions) |
| Styling | Tailwind CSS 4, Katagami type, Phosphor icons |
| Validation | Zod (shared by REST, MCP and WebMCP tool schemas) |
| Tooling | `cf` CLI for dev, migrations and deploys; Vite; Vitest |
| Observability | Workers Logs (`observability.enabled`) |

## Connect an agent

```bash
# Claude Code
claude mcp add --transport http nimbu-mirchi https://nimbu-mirchi.aditya-nawal.workers.dev/mcp
# Read-only, no sign-in
claude mcp add --transport http nimbu-mirchi-public https://nimbu-mirchi.aditya-nawal.workers.dev/mcp/public
```

Sign-in security to test against: passwords (PBKDF2), lockout after 5 wrong
tries for 5 minutes, optional TOTP 2FA (Account → Security), revocable
sessions and API keys.

## Develop

```bash
pnpm install
pnpm dev            # Node 24 (see .nvmrc); applies local D1 migrations, then http://localhost:3000
pnpm typecheck
pnpm build
```

Type is [Katagami](https://katagami.kevinliu.studio) (Serif for headings, Sans for
text, Mono for keys and URLs), self-hosted from `public/fonts/katagami/` as a
Latin subset under the SIL Open Font License (`OFL.txt` alongside).

Product, category and hero images were generated with Gemini:
`GEMINI_API_KEY=… scripts/generate-images.sh` regenerates any missing image
from `scripts/image-prompts.json`.

## Deploy

```bash
pnpm db:migrate:prod   # apply migrations to the remote D1 database
pnpm run deploy
```

Bindings (`cloudflare.config.ts`): `DB` (D1 `nimbu-mirchi-db`) and `OAUTH_KV`
(KV, OAuth clients/grants/tokens). No Durable Objects: MCP runs statelessly with
the Agents SDK's `createMcpHandler`, wrapped by
`@cloudflare/workers-oauth-provider` in `src/server.ts`.

## Layout

```
src/server.ts            worker entry: OAuth provider → MCP / Markdown / TanStack Start
src/server/shop/         shop logic (single source of truth for every door)
src/server/fns/          server functions for the UI
src/server/agent/        MCP tools, consent screen, Markdown, discovery
src/routes/api/v1/       REST API
src/webmcp/              in-page WebMCP tools
src/data/                catalogue (Indian homeware), Indian states, and types
src/components/          storefront design system
PLAN.md                  original plan (runs, scoring and traps are not built yet)
```

## Not built yet (from PLAN.md)

Per-run isolation with tasks and scoring, traps and difficulty levels, SMS /
magic-link / passkey / OAuth-ID sign-ins, CAPTCHA wall, leaderboard.
