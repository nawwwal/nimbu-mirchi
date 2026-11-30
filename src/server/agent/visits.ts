import { waitUntil } from "cloudflare:workers"
import { lt } from "drizzle-orm"
import { db } from "@/db"
import { visitLog } from "@/db/schema"
import { currentScope, countryOf } from "@/server/shop/activity"
import { identifyAgent } from "@/server/shop/agent-identity"
import { prefersMarkdown } from "./markdown"

const RETENTION_MS = 30 * 24 * 60 * 60 * 1000
const STATIC = /^\/(assets|images|fonts|_build|@vite|@id|@fs|node_modules|src)\/|^\/(favicon\.ico|manifest\.json|robots\.txt)$|\.(js|css|map|png|jpe?g|webp|svg|ico|woff2?)$/
const DISCOVERY = /^\/(llms(-full)?\.txt|sitemap\.xml|openapi\.json|\.well-known\/.*)$/

export type VisitChannel = "web" | "action" | "markdown" | "discovery" | "api" | "mcp" | "mcp-public" | "oauth"

function channelOf(request: Request, pathname: string): VisitChannel {
  if (pathname === "/mcp/public") return "mcp-public"
  if (pathname.startsWith("/mcp")) return "mcp"
  if (pathname.startsWith("/api/")) return "api"
  if (pathname.startsWith("/_serverFn")) return "action"
  if (pathname.startsWith("/oauth")) return "oauth"
  if (DISCOVERY.test(pathname)) return "discovery"
  if (pathname.endsWith(".md") || prefersMarkdown(request.headers.get("accept"))) return "markdown"
  return "web"
}

export const isVisitsPath = (pathname: string) => pathname === "/visits" || pathname.startsWith("/visits/")

async function visitorKey(request: Request) {
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for") ?? "local"
  const ua = request.headers.get("user-agent") ?? ""
  const day = new Date().toISOString().slice(0, 10)
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${ua}|${day}`))
  return [...new Uint8Array(digest).slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

interface JsonRpc {
  method?: string
  params?: { name?: string; clientInfo?: { name?: string; version?: string }; arguments?: Record<string, unknown> }
}

async function mcpDetail(peek: { text(): Promise<string> } | null) {
  if (!peek) return { detail: null, clientInfo: null }
  const text = await peek.text().catch(() => "")
  if (!text || text.length > 65_536) return { detail: null, clientInfo: null }
  let body: JsonRpc | JsonRpc[]
  try {
    body = JSON.parse(text)
  } catch {
    return { detail: null, clientInfo: null }
  }
  const calls = Array.isArray(body) ? body : [body]
  const clientInfo = calls.find((c) => c.params?.clientInfo)?.params?.clientInfo ?? null
  const detail = calls
    .map((c) => {
      if (c.method === "tools/call" && c.params?.name) {
        const args = c.params.arguments ? JSON.stringify(c.params.arguments).slice(0, 300) : ""
        return `${c.params.name}${args && args !== "{}" ? ` ${args}` : ""}`
      }
      return c.method ?? "?"
    })
    .join(", ")
    .slice(0, 500)
  return { detail, clientInfo }
}

export function startVisit(request: Request) {
  const url = new URL(request.url)
  if (request.method === "OPTIONS" || STATIC.test(url.pathname) || isVisitsPath(url.pathname)) return null
  const channel = channelOf(request, url.pathname)
  const peek = (channel === "mcp" || channel === "mcp-public") && request.method === "POST" ? request.clone() : null
  return { started: Date.now(), url, channel, peek }
}

export function finishVisit(visit: ReturnType<typeof startVisit>, request: Request, res: Response) {
  if (!visit) return
  const scope = currentScope()
  const userId = scope?.who?.user.id ?? null
  waitUntil(
    (async () => {
      const { detail: mcp, clientInfo } = await mcpDetail(visit.peek)
      const identity = identifyAgent({
        headers: request.headers,
        cf: ((request as unknown as { cf?: { verifiedBotCategory?: unknown } }).cf ?? null),
        clientInfo,
      })
      const ua = request.headers.get("user-agent") ?? ""
      const browserLike = /Mozilla\//.test(ua) && identity.id === "unknown"
      const isAgent = !browserLike || ["mcp", "mcp-public", "markdown", "discovery"].includes(visit.channel) || !!scope?.isWebmcp
      const detail = mcp ?? (scope?.webmcpTool ? `webmcp ${scope.webmcpTool}` : visit.url.search ? visit.url.search.slice(0, 300) : null)
      await db.insert(visitLog).values({
        createdAt: visit.started,
        visitor: await visitorKey(request),
        userId,
        channel: visit.channel,
        method: request.method,
        path: visit.url.pathname.slice(0, 300),
        detail,
        status: res.status,
        durationMs: Date.now() - visit.started,
        isAgent,
        agentId: identity.id === "unknown" ? null : identity.id,
        agentLabel: identity.id === "unknown" ? null : identity.label,
        agentConfidence: identity.id === "unknown" ? null : identity.confidence,
        userAgent: ua.slice(0, 300) || null,
        country: countryOf(request),
        referer: request.headers.get("referer")?.slice(0, 300) ?? null,
      })
      if (Math.random() < 0.01) await db.delete(visitLog).where(lt(visitLog.createdAt, Date.now() - RETENTION_MS))
    })().catch(() => {})
  )
}
