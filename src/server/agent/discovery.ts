/** Agent discovery documents: llms.txt, llms-full.txt, robots.txt, sitemap.xml, api-catalog, MCP server card. SERVER-ONLY. */
import { categories, products } from "@/data/catalog"
import { EXPRESS_SHIPPING, FREE_SHIPPING_THRESHOLD, formatMoney, STANDARD_SHIPPING } from "@/server/shop"
import { publicToolSpecs, toolSpecs } from "./tool-specs"

const text = (body: string, type: string, cache = "public, max-age=300") =>
  new Response(body, {
    headers: { "content-type": type, "cache-control": cache, "access-control-allow-origin": "*" },
  })

const TXT = "text/plain; charset=utf-8"

export function llmsTxt(origin: string) {
  return `# Nimbu Mirchi

> Indian homeware with a sense of humour: brass, terracotta, block-print cotton, wood and lighting. ${categories.length} categories, ${products.length} products, prices in Indian rupees (GST included), free standard shipping over ${formatMoney(FREE_SHIPPING_THRESHOLD)}, 30-day returns. People and AI agents can both shop here.

Every page has a Markdown version: send \`Accept: text/markdown\` or add \`.md\` to the URL (for example ${origin}/p/nimbu-mirchi-door-charm.md or ${origin}/index.md).

## Shop as an agent

- [MCP server (sign in with OAuth)](${origin}/mcp): Streamable HTTP. Browse, fill a bag and place orders paid from the account's Mirchi wallet. The owner approves the connection and sets spending limits. OAuth discovery: ${origin}/.well-known/oauth-protected-resource
- [MCP server, read-only](${origin}/mcp/public): no sign-in. search_products, get_product, list_categories, get_shipping_info.
- [REST API](${origin}/openapi.json): OpenAPI 3.1 under ${origin}/api/v1. Authenticate with \`Authorization: Bearer pk_live_...\`; create a key under Account, Agents and API.
- [API catalog](${origin}/.well-known/api-catalog): machine-readable index of the above.
- Activity: every call you make with an API key or OAuth connection is listed for the owner under Account, Activity (\`GET /api/v1/activity\`, or Markdown at /account/activity.md). Send \`X-Agent-Name: your-agent/1.0\` so the owner sees which agent it was; secrets are never recorded.
- Asking the owner to pay: when the wallet is short or an order is over an agent's limit, \`create_payment_link\` (MCP) or \`POST /api/v1/payment-links\` gives a ${origin}/pay/<id> link for the account owner; \`wait_for_payment\` or \`GET /api/v1/payment-links/<id>/wait\` returns the moment they pay. See the [full guide](${origin}/llms-full.txt#asking-the-owner-to-pay).

## Catalogue

- [Home](${origin}/index.md): featured products and categories
${categories.map((c) => `- [${c.name}](${origin}/c/${c.slug}.md): ${c.blurb}`).join("\n")}
- [Search](${origin}/search.md?q=mug): \`/search.md?q=<words>&category=<slug>&sort=price-asc\`

## Policies and help

- [Shipping](${origin}/shipping.md): rates, delivery times, tracking
- [Returns](${origin}/returns.md): 30-day returns, damaged items, exchanges
- [Help and contact](${origin}/help.md): frequently asked questions
- [Our story](${origin}/about.md)
- [Full reference for agents](${origin}/llms-full.txt)

## Optional

- [Sitemap](${origin}/sitemap.xml)
- [Terms](${origin}/terms) · [Privacy](${origin}/privacy)
`
}

export function llmsFullTxt(origin: string) {
  const tool = (t: { name: string; description: string }) => `- \`${t.name}\`: ${t.description}`
  return `# Nimbu Mirchi — full guide for agents

> Indian homeware shop. Everything below is how to find products and buy them without a browser.

## Ways in

1. **MCP, signed in** (${origin}/mcp): the full shop. Connect any MCP client that supports Streamable HTTP and OAuth 2.1 (Claude, Claude Code, Codex, MCP Inspector). The first connection opens a Nimbu Mirchi page where the account owner signs in, sees what the agent can do, and sets optional spending limits.
2. **MCP, read-only** (${origin}/mcp/public): no account needed. Tools: ${publicToolSpecs.map((t) => t.name).join(", ")}.
3. **REST** (${origin}/api/v1, spec at ${origin}/openapi.json): public catalogue endpoints need no key; cart, checkout, orders and wallet need \`Authorization: Bearer pk_live_...\`.
4. **Markdown pages**: any page with \`Accept: text/markdown\` or a \`.md\` suffix.

## Money and limits

- Prices are Indian rupees and include GST. In structured results and the REST API they are integer paise (₹1 = 100).
- Every account has a Mirchi wallet. Agents pay only from the wallet; they cannot enter card numbers or top it up. The owner adds funds on the website.
- The owner can set a per-order limit and a monthly limit for each connected agent, or pause it. An order over a limit is declined with a message naming the limit. If the wallet is short, the order is declined with the balance. In both cases the agent can ask the owner to pay with a payment link (below).
- Shipping: standard ${formatMoney(STANDARD_SHIPPING)} (free from ${formatMoney(FREE_SHIPPING_THRESHOLD)}), express ${formatMoney(EXPRESS_SHIPPING)}. Prices include GST.
- Orders can be cancelled until they ship (the money returns to the wallet). After delivery, request a refund for an item within 30 days.

## Typical flow

1. \`search_products\` or \`list_categories\`, then \`get_product\` to see variants and SKUs.
2. \`add_to_cart\` with a SKU and quantity.
3. \`get_checkout_quote\` for totals, \`get_wallet\` for the balance, \`list_addresses\` for a delivery address.
4. \`checkout\` with an address and shipping method. The order appears in the account as placed through the agent's name.
5. \`get_order\` to follow status: paid, processing, shipped, delivered.

## Asking the owner to pay

When the wallet balance is too low, or an order is over the agent's limit, the agent can hand the purchase to the account owner instead of failing. The errors for those cases say so.

1. Fill the bag, then \`create_payment_link\` with an address and shipping method (REST: \`POST /api/v1/payment-links\` with \`{ "address": { "addressId": "..." }, "shippingMethod": "standard", "note": "..." }\`). The bag, address, shipping and totals are frozen into the link.
2. Give the owner the returned URL (${origin}/pay/<id>). They must be signed in to the same account. They see the items, totals, your name and note, and pay through Razorpay or with their wallet, or decline. Your spending limits do not apply: the owner is paying. Links expire after 30 minutes.
3. Find out what happened, in whichever way your client supports:
   - **Long-poll** (works everywhere): \`wait_for_payment\` holds for up to 25 seconds (\`timeout_seconds\`, at most 30) and returns as soon as the link is paid, declined, cancelled or expired; when paid it includes the order. REST: \`GET /api/v1/payment-links/<id>/wait?timeout=25\`.
   - **MCP Tasks** (\`io.modelcontextprotocol/tasks\`, revision 2026-07-28): declare the extension in the request's \`_meta["io.modelcontextprotocol/clientCapabilities"].extensions\` and \`create_payment_link\` returns a task (\`resultType: "task"\`). Poll \`tasks/get\`: working while open, completed with the order as the tool result, failed (JSON-RPC error -32001 declined, -32002 expired), or cancelled. \`tasks/cancel\` cancels the link.
   - **MCP Events** (\`io.modelcontextprotocol/events\`, Beta): \`events/list\`, \`events/poll\` with a cursor, or \`events/subscribe\` for signed webhooks (Standard Webhooks; https only; the endpoint must echo a verification challenge). Event types: payment_link.created, payment_link.paid, payment_link.declined, payment_link.cancelled, payment_link.expired, order.created, order.status_changed. Push streams are not offered.
   - **REST events**: \`GET /api/v1/events?cursor=...&type=payment_link.paid\` returns events oldest first with a cursor to resume from.
   - **Webhook on the link** (REST only): pass \`callbackUrl\` (https) when creating the link to get one signed POST (Standard Webhooks headers; the \`callbackSecret\` is returned once) when it is resolved.
4. \`cancel_payment_link\` withdraws a link you created that has not been paid.

## MCP tools

${toolSpecs.map(tool).join("\n")}

## Authorization

OAuth 2.1 with PKCE and dynamic client registration.

- Protected resource metadata: ${origin}/.well-known/oauth-protected-resource
- Authorization server metadata: ${origin}/.well-known/oauth-authorization-server
- Authorize: ${origin}/oauth/authorize · Token: ${origin}/oauth/token · Register: ${origin}/oauth/register

## Catalogue

${categories.map((c) => `### ${c.name}\n${c.blurb}\n\n${products.filter((p) => p.category === c.slug).map((p) => `- [${p.name}](${origin}/p/${p.slug}.md): ${p.tagline}. From ${formatMoney(p.price)}.`).join("\n")}`).join("\n\n")}
`
}

export function robotsTxt(origin: string) {
  return `User-agent: *
Allow: /
Disallow: /api/
Disallow: /account
Disallow: /checkout
Disallow: /cart
Disallow: /oauth/
Disallow: /visits

# Agents: start at the index of machine-readable entry points.
# llms.txt: ${origin}/llms.txt
# API catalog: ${origin}/.well-known/api-catalog
Sitemap: ${origin}/sitemap.xml
`
}

export function sitemapXml(origin: string) {
  const urls = [
    "/",
    ...categories.map((c) => `/c/${c.slug}`),
    ...products.map((p) => `/p/${p.slug}`),
    "/shipping",
    "/returns",
    "/help",
    "/about",
    "/terms",
    "/privacy",
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${origin}${u}</loc></url>`).join("\n")}
</urlset>
`
}

/** RFC 9727 API catalog (application/linkset+json). */
export function apiCatalog(origin: string) {
  return {
    linkset: [
      {
        anchor: `${origin}/api/v1`,
        "service-desc": [{ href: `${origin}/openapi.json`, type: "application/vnd.oai.openapi+json;version=3.1" }],
        "service-doc": [{ href: `${origin}/llms.txt`, type: "text/plain" }],
        status: [{ href: `${origin}/api/v1/categories`, type: "application/json" }],
      },
      {
        anchor: `${origin}/mcp`,
        "service-desc": [{ href: `${origin}/.well-known/mcp/server-card.json`, type: "application/json" }],
        "service-doc": [{ href: `${origin}/llms-full.txt`, type: "text/plain" }],
      },
      {
        anchor: `${origin}/mcp/public`,
        "service-desc": [{ href: `${origin}/.well-known/mcp/server-card.json`, type: "application/json" }],
      },
    ],
  }
}

/** A simple MCP server card (draft SEP-1649 shape). */
export function mcpServerCard(origin: string) {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/mcp-server-card/v1.json",
    version: "1.0",
    serverInfo: { name: "nimbu-mirchi", title: "Nimbu Mirchi", version: "1.0.0" },
    description: "Browse the Nimbu Mirchi homeware catalogue and place orders paid from the account's wallet.",
    documentationUrl: `${origin}/llms-full.txt`,
    transport: { type: "streamable-http", endpoint: "/mcp" },
    authentication: {
      required: true,
      schemes: ["oauth2"],
      protectedResourceMetadata: `${origin}/.well-known/oauth-protected-resource`,
    },
    remotes: [
      { type: "streamable-http", url: `${origin}/mcp`, authentication: { required: true } },
      { type: "streamable-http", url: `${origin}/mcp/public`, authentication: { required: false } },
    ],
    tools: toolSpecs.map((t) => ({ name: t.name, title: t.title, description: t.description, auth: t.auth })),
  }
}

/** Serve a discovery document, or null if the path isn't one. */
export function discoveryResponse(pathname: string, origin: string): Response | null {
  switch (pathname) {
    case "/llms.txt":
      return text(llmsTxt(origin), TXT)
    case "/llms-full.txt":
      return text(llmsFullTxt(origin), TXT)
    case "/robots.txt":
      return text(robotsTxt(origin), TXT)
    case "/sitemap.xml":
      return text(sitemapXml(origin), "application/xml; charset=utf-8")
    case "/.well-known/api-catalog":
      return text(JSON.stringify(apiCatalog(origin), null, 2), 'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"')
    case "/.well-known/mcp.json":
    case "/.well-known/mcp/server-card.json":
      return text(JSON.stringify(mcpServerCard(origin), null, 2), "application/json; charset=utf-8")
    default:
      return null
  }
}
