/**
 * Worker entry. Wraps TanStack Start with:
 *  - OAuth 2.1 (@cloudflare/workers-oauth-provider): authenticated MCP at /mcp, token/registration endpoints,
 *    /.well-known/oauth-* discovery, consent screen at /oauth/authorize
 *  - /mcp/public: unauthenticated read-only MCP
 *  - Markdown for agents (Accept: text/markdown or a .md suffix) and discovery docs (llms.txt, robots, sitemap, ...)
 */
import { OAuthProvider, type OAuthHelpers } from "@cloudflare/workers-oauth-provider"
import startHandler, { createServerEntry } from "@tanstack/react-start/server-entry"
import { handleAuthorize, SCOPE } from "@/server/agent/consent"
import { discoveryResponse } from "@/server/agent/discovery"
import { beginRestTap, finishRestTap, trackMarkdown } from "@/server/agent/activity"
import { mcpHandler, publicMcpHandler } from "@/server/agent/mcp"
import { finishVisit, startVisit } from "@/server/agent/visits"
import { logActivity, runInScope } from "@/server/shop/activity"
import {
  hasMarkdownTwin,
  markdownTwinPath,
  prefersMarkdown,
  renderMarkdownPage,
  stripMarkdownSuffix,
} from "@/server/agent/markdown"

type AppEnv = Cloudflare.Env & { OAUTH_PROVIDER: OAuthHelpers }

const start = createServerEntry({ fetch: (request, opts) => startHandler.fetch(request, opts) })

function withAlternates(res: Response, path: string) {
  const type = res.headers.get("content-type") ?? ""
  if (!type.includes("text/html")) return res
  const headers = new Headers(res.headers)
  headers.append("link", `<${markdownTwinPath(path)}>; rel="alternate"; type="text/markdown"`)
  headers.append("vary", "Accept")
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

/** Everything that isn't OAuth or the MCP endpoint. */
async function defaultFetch(request: Request, env: AppEnv): Promise<Response> {
  const url = new URL(request.url)
  const { pathname } = url
  const readOnly = request.method === "GET" || request.method === "HEAD"

  if (pathname === "/oauth/authorize") return handleAuthorize(request, env.OAUTH_PROVIDER)

  if (readOnly) {
    const doc = discoveryResponse(pathname, url.origin)
    if (doc) return doc

    // `.md` suffix, or Accept: text/markdown.
    const suffixed = stripMarkdownSuffix(pathname)
    const path = suffixed ?? pathname
    if ((suffixed !== null || prefersMarkdown(request.headers.get("accept"))) && hasMarkdownTwin(path)) {
      const started = Date.now()
      const md = await renderMarkdownPage(request, path)
      if (md) {
        trackMarkdown(request, path, suffixed !== null ? "suffix" : "accept", md, started)
        return md
      }
    }
  }

  // Calls to the REST API are logged against the account they authenticate as (after the response is sent).
  const tap = pathname.startsWith("/api/v1/") ? beginRestTap(request) : null
  const res = await start.fetch(request)
  if (tap) finishRestTap(tap, request, res)
  return readOnly && hasMarkdownTwin(pathname) ? withAlternates(res, pathname) : res
}

// The OAuth resource and issuer are this site's own origin, so build one provider per origin
// (localhost in dev, the real domain in production). State lives in OAUTH_KV, so providers are interchangeable.
const providers = new Map<string, OAuthProvider<AppEnv>>()

function providerFor(origin: string) {
  let p = providers.get(origin)
  if (!p) {
    p = new OAuthProvider<AppEnv>({
      apiRoute: "/mcp",
      apiHandler: { fetch: (request, env, ctx) => mcpHandler(request, env, ctx) },
      defaultHandler: { fetch: (request, env) => defaultFetch(request, env as AppEnv) },
      authorizeEndpoint: "/oauth/authorize",
      tokenEndpoint: "/oauth/token",
      clientRegistrationEndpoint: "/oauth/register",
      scopesSupported: [SCOPE],
      resourceMetadata: { resource: `${origin}/mcp` },
      // Tokens are issued and refreshed inside the provider; this is where the account learns about it.
      tokenExchangeCallback: (o) => {
        if (o.grantType !== "authorization_code" && o.grantType !== "refresh_token") return
        const name = typeof o.props?.clientName === "string" ? o.props.clientName : "Connected agent"
        const first = o.grantType === "authorization_code"
        logActivity({
          userId: o.userId,
          channel: "oauth",
          actor: { type: "agent", id: o.clientId, name },
          action: first ? "oauth.token.issued" : "oauth.token.refreshed",
          summary: first ? `${name} was given access to the account` : `${name} refreshed its access`,
          input: { grantType: o.grantType, scope: o.scope },
        })
      },
    })
    providers.set(origin, p)
  }
  return p
}

export default {
  async fetch(request: Request, env: AppEnv, ctx: ExecutionContext) {
    const url = new URL(request.url)
    const visit = startVisit(request)
    if (url.pathname === "/mcp/public") {
      const res = await publicMcpHandler(request, env, ctx)
      finishVisit(visit, request, res)
      return res
    }
    // Everything else runs with an activity scope: the request's channel, user agent and country for the account's activity log.
    return runInScope(request, async () => {
      // RFC 9728 puts the metadata at /.well-known/oauth-protected-resource/mcp; some clients ask without the path.
      const res =
        url.pathname === "/.well-known/oauth-protected-resource"
          ? await providerFor(url.origin).fetch(new Request(`${url.origin}/.well-known/oauth-protected-resource/mcp`, request), env, ctx)
          : await providerFor(url.origin).fetch(request, env, ctx)
      finishVisit(visit, request, res)
      return res
    })
  },
}
