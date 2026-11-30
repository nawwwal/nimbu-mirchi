/** MCP servers (Streamable HTTP, stateless): authenticated /mcp and the read-only /mcp/public. SERVER-ONLY. */
import { McpServer, ProtocolError } from "@modelcontextprotocol/server"
import { createMcpHandler } from "agents/mcp/server"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { agentLimits } from "@/db/schema"
import { isAgentConnected, ShopError, type Actor } from "@/server/shop"
import { afterResponse, errorInfo, logActivity } from "@/server/shop/activity"
import { logMcp, mcpAuthActor } from "./activity"
import { installExtensions, routingHeaderRejection } from "./extensions"
import { TASKS_EXTENSION } from "./tasks"
import { publicTools, tools, type ToolDef } from "./tools"

const SERVER_INFO = { name: "Nimbu Mirchi", version: "1.0.0" }

const INSTRUCTIONS =
  "Nimbu Mirchi is an online Indian homeware shop (brass, terracotta, block-print cotton, wood, lighting). Search or browse with search_products, list_categories and get_product, add the variant SKU you want with add_to_cart, review it with get_checkout_quote, then place the order with checkout. Orders are paid from the account's Mirchi wallet within the spending limits its owner set; use get_wallet and whoami to see the balance and limits. When the wallet is short or an order is over your limit, ask the owner to pay with create_payment_link and then wait_for_payment, which returns as soon as they pay. Prices are integer paise (₹1 = 100) in structured results. This server also supports the MCP Tasks and Events extensions (payment_link.* and order.* events)."

const actorFromAuth = mcpAuthActor

/** The connected agent for this request, or a ShopError when the connection was revoked. */
async function requireAgent(): Promise<Actor> {
  const actor = actorFromAuth()
  if (!actor?.clientId) throw new ShopError("unauthorized", "This connection isn't signed in. Reconnect to Nimbu Mirchi")
  if (!(await isAgentConnected(actor.userId, actor.clientId)))
    throw new ShopError(
      "forbidden",
      `${actor.clientName ?? "This agent"} has been disconnected or paused on the account. The account owner can reconnect it under Account, Agents and API.`
    )
  return actor
}

function register(server: McpServer, list: ToolDef[], authed: boolean) {
  for (const t of list) {
    const { spec } = t
    server.registerTool(
      spec.name,
      {
        title: spec.title,
        description: spec.description,
        inputSchema: spec.input,
        annotations: {
          title: spec.title,
          readOnlyHint: spec.readOnly,
          destructiveHint: !spec.readOnly && !!spec.destructive,
          idempotentHint: spec.readOnly,
          openWorldHint: false,
        },
      },
      async (input: unknown, ctx) => {
        const started = Date.now()
        // Only calls to the authenticated server are attributable to an account.
        const log = (r: { data?: Record<string, unknown> | null; error?: { code?: string; message?: string } | null }) => {
          if (authed) logMcp(actorFromAuth(), { action: spec.name, input, durationMs: Date.now() - started, ...r })
        }
        try {
          const actor: Actor | null = authed ? await requireAgent() : null
          const req = ctx.http?.req
          const result = await t.handler(actor, input as never, {
            origin: req ? new URL(req.url).origin : "",
            // Tasks: only when this request declared the extension (per-request client capabilities).
            tasks: authed && !!server.server.getClientCapabilities()?.extensions?.[TASKS_EXTENSION],
            signal: ctx.mcpReq.signal,
          })
          log({ data: result.data })
          // MCP Tasks: answer with a CreateTaskResult (resultType "task") instead of the CallToolResult.
          if (result.task) return { resultType: "task", ...result.task } as never
          return {
            content: [{ type: "text" as const, text: result.text }],
            structuredContent: result.data,
          }
        } catch (err) {
          log({ error: errorInfo(err) })
          if (err instanceof ShopError) {
            return {
              isError: true,
              content: [{ type: "text" as const, text: err.message }],
              structuredContent: { error: { code: err.code, message: err.message } },
            }
          }
          throw err
        }
      }
    )
  }
}

const createAuthedServer = () => {
  const server = new McpServer(SERVER_INFO, { instructions: INSTRUCTIONS })
  register(server, tools as unknown as ToolDef[], true)
  installExtensions(server, async () => {
    try {
      return await requireAgent()
    } catch (e) {
      throw new ProtocolError(-32024, e instanceof Error ? e.message : "Forbidden")
    }
  })
  return server
}

const createPublicServer = () => {
  const server = new McpServer(
    { ...SERVER_INFO, name: "Nimbu Mirchi (browse)" },
    {
      instructions:
        "Read-only access to the Nimbu Mirchi catalogue: search_products, get_product, list_categories and get_shipping_info. To put things in a bag and buy, connect to /mcp with your account.",
    }
  )
  register(server, publicTools as unknown as ToolDef[], false)
  return server
}

const authedHandler = createMcpHandler(createAuthedServer, { route: "/mcp" })

/** Protocol methods logged here, from the request body. tools/call, tasks/* and events/* log themselves with their outcome. */
const HANDSHAKE = new Set(["initialize", "server/discover", "tools/list"])

async function handshakeMethods(request: Request): Promise<Array<{ method: string; params: Record<string, unknown> }>> {
  if (request.method !== "POST") return []
  try {
    const body: unknown = await request.clone().json()
    const msgs = Array.isArray(body) ? body : [body]
    return msgs.flatMap((m) => {
      const msg = m as { method?: unknown; params?: unknown } | null
      return msg && typeof msg.method === "string" && HANDSHAKE.has(msg.method)
        ? [{ method: msg.method, params: (msg.params && typeof msg.params === "object" ? msg.params : {}) as Record<string, unknown> }]
        : []
    })
  } catch {
    return []
  }
}

/** Authenticated: mount behind OAuthProvider's apiRoute. */
export async function mcpHandler(request: Request, env: unknown, ctx: ExecutionContext) {
  const rejected = await routingHeaderRejection(request)
  if (rejected) return rejected
  const started = Date.now()
  const calls = await handshakeMethods(request)
  const res = await authedHandler(request, env, ctx)
  if (calls.length) {
    // OAuthProvider puts the grant's props on the context; it is the only attribution for these requests.
    const props = (ctx as unknown as { props?: Record<string, unknown> }).props
    const actor: Actor | null =
      props && typeof props.userId === "string"
        ? { userId: props.userId, via: "mcp", clientId: typeof props.clientId === "string" ? props.clientId : undefined, clientName: typeof props.clientName === "string" ? props.clientName : undefined }
        : null
    if (actor) for (const c of calls) logHandshake(actor, c, res, Date.now() - started)
  }
  return res
}

function logHandshake(actor: Actor, c: { method: string; params: Record<string, unknown> }, res: Response, durationMs: number) {
  const error = res.status >= 400 ? { code: `http_${res.status}`, message: `The server answered ${res.status}.` } : null
  const info = c.params.clientInfo as { name?: unknown; version?: unknown } | undefined
  const clientInfo = info && typeof info.name === "string" ? { name: info.name.slice(0, 80), version: typeof info.version === "string" ? info.version.slice(0, 40) : null } : null
  const summary =
    c.method === "initialize"
      ? `Connected${clientInfo ? ` as ${clientInfo.name}${clientInfo.version ? ` ${clientInfo.version}` : ""}` : ""}`
      : c.method === "server/discover"
        ? "Looked up what the server can do"
        : "Listed the available tools"
  logActivity({
    userId: actor.userId,
    channel: "mcp",
    actor: { type: "agent", id: actor.clientId ?? null, name: actor.clientName ?? "Connected agent" },
    action: c.method,
    summary: error ? `Tried to ${c.method} · ${error.message}` : summary,
    input: c.method === "initialize" ? { protocolVersion: c.params.protocolVersion, clientInfo, capabilities: Object.keys((c.params.capabilities as object) ?? {}) } : c.params._meta ? { _meta: c.params._meta } : null,
    outcome: error ? "error" : "ok",
    errorCode: error?.code,
    errorMessage: error?.message,
    httpStatus: res.status,
    durationMs,
    clientInfo,
  })
  if (clientInfo && actor.clientId) rememberClientInfo(actor, clientInfo)
}

/** The server is stateless, so what the client said in `initialize` is kept with its connection for later calls. */
function rememberClientInfo(actor: Actor, info: { name: string; version: string | null }) {
  afterResponse(() =>
    db
      .update(agentLimits)
      .set({ clientInfo: JSON.stringify(info) })
      .where(and(eq(agentLimits.userId, actor.userId), eq(agentLimits.clientId, actor.clientId!)))
  )
}
/** Unauthenticated, read-only. */
export const publicMcpHandler = createMcpHandler(createPublicServer, { route: "/mcp/public" })
