import { and, desc, eq, gte, isNull, notInArray, sql } from "drizzle-orm"
import { db } from "@/db"
import { agentLimits, apiKeys, orders, users } from "@/db/schema"
import { logActivity } from "./activity"
import { randomAlnum, sha256Hex } from "./crypto"
import { newId, ShopError } from "./errors"
import { toSessionUser } from "./auth"
import { formatMoney } from "./money"
import type { Actor } from "./types"

/* ------------------------------ API keys ------------------------------ */

export const API_KEY_SCOPES = ["read", "purchase"] as const

export interface ApiKeyView {
  id: string
  name: string
  prefix: string
  scopes: string[]
  createdAt: string
  lastUsedAt: string | null
  revokedAt: string | null
}

const toKeyView = (k: typeof apiKeys.$inferSelect): ApiKeyView => ({
  id: k.id,
  name: k.name,
  prefix: k.prefix,
  scopes: k.scopes,
  createdAt: new Date(k.createdAt).toISOString(),
  lastUsedAt: k.lastUsedAt ? new Date(k.lastUsedAt).toISOString() : null,
  revokedAt: k.revokedAt ? new Date(k.revokedAt).toISOString() : null,
})

/** Create a key. The full secret is returned once and never stored. Also registers the key as a connected agent. */
export async function createApiKey(userId: string, name: string, scopes: string[] = [...API_KEY_SCOPES]) {
  const label = name.trim()
  if (!label) throw new ShopError("invalid_request", "Give the key a name so you can recognise it later.")
  const active = await db
    .select({ id: apiKeys.id })
    .from(apiKeys)
    .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .all()
  if (active.length >= 20) throw new ShopError("conflict", "You've reached the limit of 20 active keys. Revoke one first.")
  const key = `pk_live_${randomAlnum(32)}`
  const id = newId()
  await db.insert(apiKeys).values({
    id,
    userId,
    name: label.slice(0, 80),
    prefix: key.slice(0, 12),
    hash: await sha256Hex(key),
    scopes: scopes.filter((s) => (API_KEY_SCOPES as readonly string[]).includes(s)),
  })
  await db.insert(agentLimits).values({
    id: newId(),
    userId,
    kind: "api_key",
    clientId: id,
    clientName: label.slice(0, 80),
  })
  const row = (await db.select().from(apiKeys).where(eq(apiKeys.id, id)).get())!
  logActivity({
    userId,
    channel: "account",
    action: "apikey.created",
    summary: `Created the API key “${label.slice(0, 80)}”`,
    input: { name: label.slice(0, 80), scopes: row.scopes },
  })
  return { ...toKeyView(row), key }
}

export async function listApiKeys(userId: string) {
  const rows = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.userId, userId))
    .orderBy(desc(apiKeys.createdAt))
    .all()
  return rows.map(toKeyView)
}

export async function revokeApiKey(userId: string, id: string) {
  const named = await db.select({ name: apiKeys.name, prefix: apiKeys.prefix }).from(apiKeys).where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId))).get()
  const res = await db
    .update(apiKeys)
    .set({ revokedAt: Date.now() })
    .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
    .returning({ id: apiKeys.id })
  if (!res.length) throw new ShopError("not_found", "That key doesn't exist or was already revoked.")
  await db
    .delete(agentLimits)
    .where(and(eq(agentLimits.userId, userId), eq(agentLimits.kind, "api_key"), eq(agentLimits.clientId, id)))
  logActivity({
    userId,
    channel: "account",
    action: "apikey.revoked",
    summary: `Revoked the API key “${named?.name ?? "unnamed"}”`,
    input: { id },
  })
  return { ok: true as const }
}

/** Resolve a bearer token to an actor, or null when it's not a valid live key. */
export async function authenticateApiKey(bearer: string) {
  if (!bearer.startsWith("pk_live_")) return null
  const k = await db
    .select()
    .from(apiKeys)
    .where(and(eq(apiKeys.hash, await sha256Hex(bearer)), isNull(apiKeys.revokedAt)))
    .get()
  if (!k) return null
  const u = await db.select().from(users).where(eq(users.id, k.userId)).get()
  if (!u) return null
  const now = Date.now()
  if (!k.lastUsedAt || now - k.lastUsedAt > 60_000)
    await db.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, k.id))
  const actor: Actor = {
    userId: u.id,
    via: "api",
    clientId: k.id,
    clientName: k.name,
    scopes: k.scopes,
  }
  return { user: toSessionUser(u), actor }
}

/* ------------------------- Connected agents ------------------------- */

function monthStart() {
  const d = new Date()
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)
}

/** Cents this client has spent on live (not cancelled/refunded) orders it paid for itself this month. */
export async function monthlySpend(userId: string, clientId: string) {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${orders.total}), 0)` })
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        eq(orders.clientId, clientId),
        gte(orders.createdAt, monthStart()),
        notInArray(orders.status, ["cancelled", "refunded"]),
        // Orders the owner paid through a payment link are the owner's spending, not the agent's.
        isNull(orders.paymentLinkId)
      )
    )
  return Number(row?.total ?? 0)
}

export interface AgentView {
  id: string
  kind: "api_key" | "oauth"
  clientId: string
  name: string
  perOrderLimit: number | null
  monthlyLimit: number | null
  enabled: boolean
  spentThisMonth: number
  connectedAt: string
  lastUsedAt: string | null
}

export async function listAgents(userId: string): Promise<AgentView[]> {
  const rows = await db
    .select()
    .from(agentLimits)
    .where(eq(agentLimits.userId, userId))
    .orderBy(desc(agentLimits.createdAt))
    .all()
  return Promise.all(
    rows.map(async (a) => ({
      id: a.id,
      kind: a.kind as AgentView["kind"],
      clientId: a.clientId,
      name: a.clientName,
      perOrderLimit: a.perOrderLimit,
      monthlyLimit: a.monthlyLimit,
      enabled: a.enabled,
      spentThisMonth: await monthlySpend(userId, a.clientId),
      connectedAt: new Date(a.createdAt).toISOString(),
      lastUsedAt: a.lastUsedAt ? new Date(a.lastUsedAt).toISOString() : null,
    }))
  )
}

/** Call when a user approves an OAuth client (MCP). Idempotent: refreshes the name, keeps limits. */
export async function upsertAgentClient(userId: string, clientId: string, clientName: string) {
  const name = clientName.trim().slice(0, 80) || "Connected agent"
  await db
    .insert(agentLimits)
    .values({ id: newId(), userId, kind: "oauth", clientId, clientName: name })
    .onConflictDoUpdate({
      target: [agentLimits.userId, agentLimits.kind, agentLimits.clientId],
      set: { clientName: name, enabled: true },
    })
  const row = await db
    .select()
    .from(agentLimits)
    .where(and(eq(agentLimits.userId, userId), eq(agentLimits.kind, "oauth"), eq(agentLimits.clientId, clientId)))
    .get()
  return row!
}

/** True when the user still has this OAuth client connected (and not paused). */
export async function isAgentConnected(userId: string, clientId: string) {
  const row = await db
    .select()
    .from(agentLimits)
    .where(and(eq(agentLimits.userId, userId), eq(agentLimits.clientId, clientId)))
    .get()
  return !!row && row.enabled
}

export async function setAgentLimits(
  userId: string,
  id: string,
  input: { perOrderLimit?: number | null; monthlyLimit?: number | null; enabled?: boolean; /** The caller logs this change itself. */ quiet?: boolean }
) {
  const patch: Partial<typeof agentLimits.$inferInsert> = {}
  for (const k of ["perOrderLimit", "monthlyLimit"] as const) {
    const v = input[k]
    if (v === undefined) continue
    if (v !== null && (!Number.isInteger(v) || v < 0))
      throw new ShopError("invalid_request", "Limits are amounts in paise, zero or more.")
    patch[k] = v
  }
  if (input.enabled !== undefined) patch.enabled = input.enabled
  const res = await db
    .update(agentLimits)
    .set(patch)
    .where(and(eq(agentLimits.id, id), eq(agentLimits.userId, userId)))
    .returning({ id: agentLimits.id })
  if (!res.length) throw new ShopError("not_found", "That agent isn't connected to your account.")
  const view = (await listAgents(userId)).find((a) => a.id === id)!
  if (!input.quiet) {
    const changed: string[] = []
    if (input.enabled !== undefined) changed.push(input.enabled ? `Resumed ${view.name}` : `Paused ${view.name}`)
    if (input.perOrderLimit !== undefined || input.monthlyLimit !== undefined) {
      const lim = (v: number | null) => (v == null ? "no limit" : formatMoney(v))
      changed.push(`Changed ${view.name}'s limits to ${lim(view.perOrderLimit)} per order and ${lim(view.monthlyLimit)} per month`)
    }
    if (changed.length)
      logActivity({
        userId,
        channel: "oauth",
        actor: { type: "person", id: null, name: null },
        action: input.enabled !== undefined && changed.length === 1 ? (input.enabled ? "agent.resumed" : "agent.paused") : "agent.limits_changed",
        summary: changed.join(" · "),
        input: { agent: view.name, kind: view.kind, ...(input.enabled !== undefined ? { enabled: input.enabled } : {}), perOrderLimitCents: view.perOrderLimit, monthlyLimitCents: view.monthlyLimit },
      })
  }
  return view
}

/** Disconnect an agent. API keys are revoked; OAuth clients lose access (the MCP layer should check isAgentConnected). */
export async function disconnectAgent(userId: string, id: string) {
  const a = await db
    .select()
    .from(agentLimits)
    .where(and(eq(agentLimits.id, id), eq(agentLimits.userId, userId)))
    .get()
  if (!a) throw new ShopError("not_found", "That agent isn't connected to your account.")
  if (a.kind === "api_key") {
    await db
      .update(apiKeys)
      .set({ revokedAt: Date.now() })
      .where(and(eq(apiKeys.id, a.clientId), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
  }
  await db.delete(agentLimits).where(eq(agentLimits.id, id))
  logActivity({
    userId,
    channel: "oauth",
    action: "agent.disconnected",
    summary: `Disconnected ${a.clientName}${a.kind === "api_key" ? " and revoked its key" : ""}`,
    input: { agent: a.clientName, kind: a.kind },
  })
  return { ok: true as const }
}

/** Enforce a connected agent's switches and spending limits for an order total. Throws a ShopError. */
export async function assertAgentMayPurchase(actor: Actor, totalCents: number) {
  const a = await db
    .select()
    .from(agentLimits)
    .where(and(eq(agentLimits.userId, actor.userId), eq(agentLimits.clientId, actor.clientId!)))
    .get()
  if (!a)
    throw new ShopError("forbidden", `${actor.clientName ?? "This agent"} is no longer connected to the account.`)
  if (!a.enabled)
    throw new ShopError("forbidden", `Purchases by ${a.clientName} are turned off for this account.`)
  if (a.perOrderLimit != null && totalCents > a.perOrderLimit)
    throw new ShopError(
      "limit_exceeded",
      `This order (${formatMoney(totalCents)}) is over the ${formatMoney(a.perOrderLimit)} per-order limit set for ${a.clientName}.`
    )
  if (a.monthlyLimit != null) {
    const spent = await monthlySpend(actor.userId, a.clientId)
    if (spent + totalCents > a.monthlyLimit)
      throw new ShopError(
        "limit_exceeded",
        `This order (${formatMoney(totalCents)}) would take ${a.clientName} over its ${formatMoney(a.monthlyLimit)} monthly limit (${formatMoney(spent)} already spent this month).`
      )
  }
  await db.update(agentLimits).set({ lastUsedAt: Date.now() }).where(eq(agentLimits.id, a.id))
}
