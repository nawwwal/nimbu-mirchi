/**
 * Activity log (Account > Activity): a per-account timeline of what agents and the owner did.
 * Writes run in `waitUntil` and never throw, so logging can't slow down or break a request.
 * Not the same thing as `shop_events` (state changes for MCP Events and webhooks). Server-only.
 */
import { AsyncLocalStorage } from "node:async_hooks"
import { waitUntil } from "cloudflare:workers"
import { and, desc, eq, gt, inArray, lt, lte, or, sql } from "drizzle-orm"
import { db } from "@/db"
import { activityLog, agentLimits } from "@/db/schema"
import {
  ACTIVITY_MAX_ROWS,
  ACTIVITY_RETENTION_DAYS,
  failureReason,
  isActivityChannel,
  maskSecretsInText,
  serializeInput,
  type ActivityActorType,
  type ActivityChannel,
} from "./activity-core"
import { identifyAgent, type AgentConfidence, type AgentIdentity } from "./agent-identity"
import { newId, ShopError } from "./errors"
import type { Actor, SessionUser } from "./types"

export * from "./activity-core"

/* ------------------------------ Request scope ------------------------------ */

export interface AuthedLike {
  user: SessionUser
  actor: Actor
  method: "api_key" | "session"
}

/** Per-request facts the log needs but the shop layer doesn't carry. Held in AsyncLocalStorage. */
export interface ActivityScope {
  channel: ActivityChannel
  userAgent: string | null
  country: string | null
  /** Set when the request authenticated (by the request helpers). */
  who?: AuthedLike
  /** `X-Nimbu-Client: webmcp` and `X-Nimbu-Tool`: an in-page assistant working through the session. */
  webmcpTool: string | null
  isWebmcp: boolean
  /** Request headers and Cloudflare's `request.cf`, kept so agents can be recognised when the row is written. */
  headers: Headers
  cf: Record<string, unknown> | null
}

const als = new AsyncLocalStorage<ActivityScope>()

export const currentScope = () => als.getStore()

function channelFor(pathname: string): ActivityChannel {
  if (pathname.startsWith("/mcp")) return "mcp"
  if (pathname.startsWith("/api/v1/auth")) return "auth"
  if (pathname.startsWith("/api/")) return "api"
  if (pathname.startsWith("/oauth") || pathname.startsWith("/.well-known")) return "oauth"
  return "web"
}

export function countryOf(request: Request): string | null {
  const cf = (request as Request & { cf?: { country?: string } }).cf
  const c = cf?.country ?? request.headers.get("cf-ipcountry")
  return c && /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : null
}

/** Run `fn` with this request's activity scope available to `currentScope()`. */
export function runInScope<T>(request: Request, fn: () => T): T {
  let pathname = "/"
  try {
    pathname = new URL(request.url).pathname
  } catch {
    /* keep default */
  }
  const tool = request.headers.get("x-nimbu-tool")
  const scope: ActivityScope = {
    channel: channelFor(pathname),
    userAgent: request.headers.get("user-agent")?.slice(0, 300) ?? null,
    country: countryOf(request),
    webmcpTool: tool && /^[a-z][a-z0-9_]{0,63}$/.test(tool) ? tool : null,
    headers: request.headers,
    cf: ((request as Request & { cf?: Record<string, unknown> }).cf ?? null) as Record<string, unknown> | null,
    isWebmcp: request.headers.get("x-nimbu-client") === "webmcp" || request.headers.get("x-nimbu-via") === "webmcp",
  }
  return als.run(scope, fn)
}

/** Called by the request helpers once a request is known to belong to an account. */
export function noteAuthed(a: AuthedLike, overwrite = true) {
  const s = als.getStore()
  if (s && (overwrite || !s.who)) s.who = a
}

export interface ActivityActor {
  type: ActivityActorType
  id: string | null
  name: string | null
}

export const OWNER: ActivityActor = { type: "person", id: null, name: null }

/** Who an authenticated request is, as the log shows it. */
export function actorOf(a: AuthedLike, scope = currentScope()): { channelHint?: ActivityChannel; actor: ActivityActor } {
  if (a.method === "api_key") return { actor: { type: "api_key", id: a.actor.clientId ?? null, name: a.actor.clientName ?? "API key" } }
  if (scope?.isWebmcp) return { channelHint: "webmcp", actor: { type: "agent", id: "webmcp", name: "Browser assistant" } }
  return { actor: OWNER }
}

/* --------------------------------- Writing --------------------------------- */

export interface ActivityEntry {
  userId: string
  /** Defaults to the request's channel. */
  channel?: ActivityChannel
  /** Defaults to the account owner. */
  actor?: ActivityActor
  action: string
  summary: string
  /** Anything; redacted and truncated before it is stored. */
  input?: unknown
  outcome?: "ok" | "error"
  errorCode?: string | null
  errorMessage?: string | null
  httpStatus?: number | null
  durationMs?: number | null
  userAgent?: string | null
  country?: string | null
  /** MCP `initialize` clientInfo, when this row is the initialize call (otherwise the remembered one is used). */
  clientInfo?: { name?: string | null; version?: string | null } | null
}

/** Work out which product is behind an agent or API key, using the request and what we remember about the client. */
async function identify(e: ActivityEntry, scope: ActivityScope | undefined): Promise<AgentIdentity | null> {
  const actor = e.actor ?? OWNER
  if ((actor.type === "person" && actor.name !== "Someone") || !scope) return null
  let clientInfo = e.clientInfo ?? null
  if (!clientInfo && actor.id && actor.type === "agent" && actor.id !== "webmcp") {
    const row = await db
      .select({ info: agentLimits.clientInfo })
      .from(agentLimits)
      .where(and(eq(agentLimits.userId, e.userId), eq(agentLimits.clientId, actor.id)))
      .get()
    if (row?.info) {
      try {
        clientInfo = JSON.parse(row.info)
      } catch {
        /* ignore a bad value */
      }
    }
  }
  return identifyAgent({
    headers: scope.headers,
    cf: scope.cf,
    clientInfo,
    oauthClientName: actor.type === "agent" && actor.id !== "webmcp" ? actor.name : null,
    fallbackName: actor.name,
  })
}

function toRow(e: ActivityEntry, scope: ActivityScope | undefined, who: AgentIdentity | null): typeof activityLog.$inferInsert {
  const actor = e.actor ?? OWNER
  return {
    id: newId(),
    userId: e.userId,
    channel: e.channel ?? scope?.channel ?? "web",
    actorType: actor.type,
    actorId: actor.id,
    actorName: actor.name?.slice(0, 80) ?? null,
    action: e.action.slice(0, 160),
    summary: maskSecretsInText(e.summary).slice(0, 400),
    input: serializeInput(e.input),
    outcome: e.outcome ?? "ok",
    errorCode: e.errorCode?.slice(0, 60) ?? null,
    errorMessage: e.errorMessage ? maskSecretsInText(e.errorMessage).slice(0, 300) : null,
    httpStatus: e.httpStatus ?? null,
    durationMs: e.durationMs != null ? Math.max(0, Math.round(e.durationMs)) : null,
    userAgent: (e.userAgent === undefined ? scope?.userAgent : e.userAgent) ?? null,
    country: (e.country === undefined ? scope?.country : e.country) ?? null,
    agentId: who?.id ?? null,
    agentVendor: who?.vendor ?? null,
    agentLabel: who?.label ?? null,
    agentConfidence: who?.confidence ?? null,
    agentSignals: who?.signals.length ? JSON.stringify(who.signals) : null,
  }
}

/** Awaitable write. Swallows every failure. */
export async function writeActivity(e: ActivityEntry, scope: ActivityScope | undefined = currentScope()) {
  try {
    let who: AgentIdentity | null = null
    try {
      who = await identify(e, scope)
    } catch {
      /* the row is still worth writing */
    }
    await db.insert(activityLog).values(toRow(e, scope, who))
    // Housekeeping rides along on a small share of writes, so there is no cron.
    if (Math.random() < 1 / 40) await pruneActivity(e.userId)
  } catch (err) {
    console.error("[activity] could not write", err)
  }
}

/** Fire and forget: the row is written after the response is sent. */
export function logActivity(e: ActivityEntry) {
  const job = writeActivity(e, currentScope())
  try {
    waitUntil(job)
  } catch {
    /* outside a request (scripts, tests): the promise just runs */
  }
}

/** Run `job` after the response (or just run it when there is no request). Never rejects. */
export function afterResponse(job: () => Promise<unknown>) {
  const p = job().catch((err) => console.error("[activity] background job failed", err))
  try {
    waitUntil(p)
  } catch {
    /* outside a request */
  }
}

/** Old rows go: anything past the retention window, and anything beyond the newest ACTIVITY_MAX_ROWS. */
export async function pruneActivity(userId: string) {
  const cutoff = Date.now() - ACTIVITY_RETENTION_DAYS * 86_400_000
  await db
    .delete(activityLog)
    .where(
      and(
        eq(activityLog.userId, userId),
        or(
          lt(activityLog.createdAt, cutoff),
          lte(activityLog.seq, sql`(select seq from activity_log where user_id = ${userId} order by seq desc limit 1 offset ${ACTIVITY_MAX_ROWS})`)
        )
      )
    )
}

/**
 * Run `fn` and log how it went, as the account owner (or whoever the request authenticated as).
 * `ok` writes the sentence for a success; `verb` completes "Tried to ..." for a failure. Re-throws.
 */
export async function tracked<T>(
  o: { userId: string; channel?: ActivityChannel; actor?: ActivityActor; action: string; input?: unknown; ok: (result: T) => string; verb: string },
  fn: () => Promise<T>
): Promise<T> {
  const started = Date.now()
  try {
    const result = await fn()
    logActivity({ userId: o.userId, channel: o.channel, actor: o.actor, action: o.action, input: o.input, summary: o.ok(result), durationMs: Date.now() - started })
    return result
  } catch (err) {
    const e = errorInfo(err)
    logActivity({
      userId: o.userId,
      channel: o.channel,
      actor: o.actor,
      action: o.action,
      input: o.input,
      summary: `Tried to ${o.verb} · ${failureReason(e)}`,
      outcome: "error",
      errorCode: e.code,
      errorMessage: e.message,
      durationMs: Date.now() - started,
    })
    throw err
  }
}

export function errorInfo(err: unknown): { code: string; message: string } {
  if (err instanceof ShopError) return { code: err.code, message: err.message }
  const code = (err as { code?: unknown } | null)?.code
  const message = err instanceof Error ? err.message : "Something went wrong."
  return { code: typeof code === "string" || typeof code === "number" ? String(code) : "internal_error", message }
}

/* --------------------------------- Reading --------------------------------- */

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

export interface ActivityView {
  seq: number
  id: string
  createdAt: string
  channel: ActivityChannel
  actor: ActivityActor
  action: string
  summary: string
  input: JsonValue
  outcome: "ok" | "error"
  errorCode: string | null
  errorMessage: string | null
  httpStatus: number | null
  durationMs: number | null
  userAgent: string | null
  country: string | null
  /** Which product was behind the call, and why we think so. Null for the account owner. */
  agent: { id: string; vendor: string | null; label: string; confidence: AgentConfidence; signals: string[] } | null
}

function toView(r: typeof activityLog.$inferSelect): ActivityView {
  let input: JsonValue = null
  if (r.input) {
    try {
      input = JSON.parse(r.input) as JsonValue
    } catch {
      input = r.input
    }
  }
  return {
    seq: r.seq,
    id: r.id,
    createdAt: new Date(r.createdAt).toISOString(),
    channel: (isActivityChannel(r.channel) ? r.channel : "web") as ActivityChannel,
    actor: { type: r.actorType as ActivityActorType, id: r.actorId, name: r.actorName },
    action: r.action,
    summary: r.summary,
    input,
    outcome: r.outcome === "error" ? "error" : "ok",
    errorCode: r.errorCode,
    errorMessage: r.errorMessage,
    httpStatus: r.httpStatus,
    durationMs: r.durationMs,
    userAgent: r.userAgent,
    country: r.country,
    agent: r.agentId
      ? {
          id: r.agentId,
          vendor: r.agentVendor,
          label: r.agentLabel ?? r.agentId,
          confidence: (r.agentConfidence ?? "guessed") as AgentConfidence,
          signals: parseSignals(r.agentSignals),
        }
      : null,
  }
}

function parseSignals(raw: string | null): string[] {
  if (!raw) return []
  try {
    const v = JSON.parse(raw)
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

export interface ActivityQuery {
  /** Only rows newer than this cursor (live polling). */
  after?: number
  /** Only rows older than this cursor ("Show earlier"). */
  before?: number
  limit?: number
  /** An agent's or key's id, or `you` for the account owner. */
  agent?: string
  /** A product from the agent registry (`claude-code`, `cursor`, `script`...). */
  app?: string
  /** A vendor name (`Anthropic`, `OpenAI`...). */
  vendor?: string
  /** One channel or several. */
  channels?: ActivityChannel[]
  errorsOnly?: boolean
}

export interface ActivityPage {
  /** Newest first. */
  items: ActivityView[]
  /** More rows exist beyond this page (older for the default and `before`; newer than `limit` for `after`). */
  hasMore: boolean
  /** The highest `seq` returned, or the `after` you passed when nothing is new. Pass it back as `after`. */
  cursor: number
}

export async function listActivity(userId: string, q: ActivityQuery = {}): Promise<ActivityPage> {
  const limit = Math.min(Math.max(q.limit ?? 50, 1), 200)
  const where = [eq(activityLog.userId, userId)]
  if (q.after != null) where.push(gt(activityLog.seq, q.after))
  if (q.before != null) where.push(lt(activityLog.seq, q.before))
  if (q.agent) where.push(q.agent === "you" ? eq(activityLog.actorType, "person") : eq(activityLog.actorId, q.agent))
  if (q.app) where.push(eq(activityLog.agentId, q.app))
  if (q.vendor) where.push(eq(activityLog.agentVendor, q.vendor))
  if (q.channels?.length) where.push(inArray(activityLog.channel, q.channels))
  if (q.errorsOnly) where.push(eq(activityLog.outcome, "error"))
  const rows = await db
    .select()
    .from(activityLog)
    .where(and(...where))
    .orderBy(desc(activityLog.seq))
    .limit(limit + 1)
    .all()
  const items = rows.slice(0, limit).map(toView)
  return { items, hasMore: rows.length > limit, cursor: items[0]?.seq ?? q.after ?? 0 }
}

export interface ActivityActorSummary {
  /** Filter value: the agent's or key's id, or `you`. */
  id: string
  type: ActivityActorType
  name: string
  count: number
}

/** Everyone with rows in the log, for the filter menu. The owner is always `you`. */
export async function listActivityActors(userId: string): Promise<ActivityActorSummary[]> {
  const rows = await db
    .select({
      type: activityLog.actorType,
      id: activityLog.actorId,
      name: sql<string | null>`max(${activityLog.actorName})`,
      count: sql<number>`count(*)`,
      last: sql<number>`max(${activityLog.seq})`,
    })
    .from(activityLog)
    .where(eq(activityLog.userId, userId))
    .groupBy(activityLog.actorType, sql`coalesce(${activityLog.actorId}, '')`)
    .orderBy(desc(sql`max(${activityLog.seq})`))
    .limit(60)
    .all()
  const out: ActivityActorSummary[] = []
  for (const r of rows) {
    const type = r.type as ActivityActorType
    if (type === "person") out.push({ id: "you", type, name: "You", count: Number(r.count) })
    else if (r.id) out.push({ id: r.id, type, name: r.name || (type === "api_key" ? "API key" : "Agent"), count: Number(r.count) })
  }
  return out
}

export interface ActivityAppSummary {
  id: string
  label: string
  vendor: string | null
  count: number
}

/** The products (Claude Code, Cursor, Script...) that have made calls, most recent first. */
export async function listActivityApps(userId: string): Promise<ActivityAppSummary[]> {
  const rows = await db
    .select({
      id: activityLog.agentId,
      vendor: sql<string | null>`max(${activityLog.agentVendor})`,
      label: sql<string | null>`max(${activityLog.agentLabel})`,
      count: sql<number>`count(*)`,
    })
    .from(activityLog)
    .where(and(eq(activityLog.userId, userId), sql`${activityLog.agentId} is not null`))
    .groupBy(activityLog.agentId)
    .orderBy(desc(sql`max(${activityLog.seq})`))
    .limit(40)
    .all()
  return rows.filter((r) => r.id).map((r) => ({ id: r.id!, label: (r.label ?? r.id!).replace(/\s+v?\d[\w.+-]*$/, ""), vendor: r.vendor, count: Number(r.count) }))
}

/** The product most recently seen behind each agent or key (actor id), for logos on the Agents page. */
export async function latestAppByActor(userId: string): Promise<Map<string, { id: string; label: string }>> {
  const rows = await db
    .select({ actorId: activityLog.actorId, id: activityLog.agentId, label: activityLog.agentLabel })
    .from(activityLog)
    .where(
      and(
        eq(activityLog.userId, userId),
        sql`${activityLog.seq} in (select max(seq) from activity_log where user_id = ${userId} and actor_id is not null and agent_id is not null group by actor_id)`
      )
    )
    .all()
  return new Map(rows.filter((r) => r.actorId && r.id).map((r) => [r.actorId!, { id: r.id!, label: r.label ?? r.id! }]))
}

/** Parses `channel=mcp,api` style input into valid channels. */
export function parseChannels(raw: string | null | undefined): ActivityChannel[] | undefined {
  const list = (raw ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter(isActivityChannel)
  return list.length ? Array.from(new Set(list)) : undefined
}

