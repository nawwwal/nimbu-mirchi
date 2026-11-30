import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm"
import { waitUntil } from "cloudflare:workers"
import { db } from "@/db"
import { shopEvents } from "@/db/schema"
import { ShopError } from "./errors"
import { decodeCursor, encodeCursor } from "./webhook-core"

/**
 * Append-only per-account event log. `seq` is the position every event consumer resumes from: the
 * MCP Events extension (`events/poll`, webhooks), `GET /api/v1/events`, and `wait_for_payment`.
 * Payloads are minimal on purpose (ids, status, amounts); fetch the full object with a tool.
 */

export const EVENT_TYPES = [
  "payment_link.created",
  "payment_link.paid",
  "payment_link.declined",
  "payment_link.cancelled",
  "payment_link.expired",
  "order.created",
  "order.status_changed",
] as const
export type ShopEventType = (typeof EVENT_TYPES)[number]

export const isEventType = (v: string): v is ShopEventType => (EVENT_TYPES as readonly string[]).includes(v)

export interface ShopEventView {
  seq: number
  id: string
  type: string
  subject: string
  data: Record<string, unknown>
  createdAt: string
}

/* ------------------------- Event type catalogue ------------------------- */

const linkPayload = {
  type: "object",
  required: ["paymentLinkId", "status", "total", "currency"],
  properties: {
    paymentLinkId: { type: "string", description: "The payment link id (pl_...)." },
    status: { type: "string", enum: ["open", "paid", "declined", "cancelled", "expired"] },
    total: { type: "integer", description: "Amount to pay, in paise." },
    currency: { type: "string", const: "INR" },
    orderNumber: { type: ["string", "null"], description: "Set once the link is paid." },
    agent: { type: ["string", "null"], description: "Name of the agent that created the link." },
  },
}

const linkArgs = {
  type: "object",
  properties: {
    payment_link_id: { type: "string", description: "Only events for this payment link." },
  },
  additionalProperties: false,
}

const orderArgs = {
  type: "object",
  properties: {
    order_number: { type: "string", description: "Only events for this order, e.g. NM-12345." },
  },
  additionalProperties: false,
}

export interface EventTypeDescriptor {
  name: ShopEventType
  description: string
  inputSchema: Record<string, unknown>
  payloadSchema: Record<string, unknown>
}

export const EVENT_DESCRIPTORS: EventTypeDescriptor[] = [
  {
    name: "payment_link.created",
    description: "An agent asked the account owner to pay for a bag with a payment link.",
    inputSchema: linkArgs,
    payloadSchema: linkPayload,
  },
  {
    name: "payment_link.paid",
    description: "The account owner paid a payment link. The order it created is in orderNumber.",
    inputSchema: linkArgs,
    payloadSchema: linkPayload,
  },
  {
    name: "payment_link.declined",
    description: "The account owner declined a payment link.",
    inputSchema: linkArgs,
    payloadSchema: linkPayload,
  },
  {
    name: "payment_link.cancelled",
    description: "The agent that created a payment link cancelled it before it was paid.",
    inputSchema: linkArgs,
    payloadSchema: linkPayload,
  },
  {
    name: "payment_link.expired",
    description: "A payment link expired unpaid (links are open for 30 minutes).",
    inputSchema: linkArgs,
    payloadSchema: linkPayload,
  },
  {
    name: "order.created",
    description: "An order was placed on the account, at checkout or by paying a payment link.",
    inputSchema: orderArgs,
    payloadSchema: {
      type: "object",
      required: ["orderNumber", "status", "total", "currency"],
      properties: {
        orderNumber: { type: "string" },
        status: { type: "string", const: "paid" },
        total: { type: "integer", description: "Paise." },
        currency: { type: "string", const: "INR" },
        paymentLinkId: { type: ["string", "null"] },
      },
    },
  },
  {
    name: "order.status_changed",
    description: "An order moved to a new status: processing, shipped, delivered or cancelled.",
    inputSchema: {
      ...orderArgs,
      properties: {
        ...orderArgs.properties,
        status: { type: "string", enum: ["processing", "shipped", "delivered", "cancelled"], description: "Only changes to this status." },
      },
    },
    payloadSchema: {
      type: "object",
      required: ["orderNumber", "from", "status"],
      properties: {
        orderNumber: { type: "string" },
        from: { type: "string" },
        status: { type: "string" },
        total: { type: "integer", description: "Paise." },
      },
    },
  },
]

export const eventDescriptor = (name: string) => EVENT_DESCRIPTORS.find((d) => d.name === name)

export type EventFilter = { subject?: string; status?: string }

/** Validate subscription arguments against the event type's inputSchema. Throws `invalid_request`. */
export function parseEventArguments(name: ShopEventType, args: unknown): EventFilter {
  if (args == null) return {}
  if (typeof args !== "object" || Array.isArray(args)) throw new ShopError("invalid_request", "arguments must be an object.")
  const d = eventDescriptor(name)!
  const allowed = Object.keys((d.inputSchema.properties ?? {}) as object)
  const out: EventFilter = {}
  for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
    if (!allowed.includes(k)) throw new ShopError("invalid_request", `Unknown argument "${k}" for ${name}. Allowed: ${allowed.join(", ") || "none"}.`)
    if (typeof v !== "string" || !v || v.length > 80) throw new ShopError("invalid_request", `Argument "${k}" must be a non-empty string.`)
    if (k === "payment_link_id") out.subject = v
    else if (k === "order_number") out.subject = v.toUpperCase()
    else if (k === "status") {
      if (!["processing", "shipped", "delivered", "cancelled"].includes(v))
        throw new ShopError("invalid_request", 'status must be one of "processing", "shipped", "delivered", "cancelled".')
      out.status = v
    }
  }
  return out
}

export function matchesFilter(e: { subject: string; data: Record<string, unknown> }, f: EventFilter) {
  if (f.subject && e.subject !== f.subject) return false
  if (f.status && e.data.status !== f.status) return false
  return true
}

/* ------------------------------ Writing ------------------------------ */

const eventId = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return `evt_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`
}

/** An insert statement for the event, to include in a `db.batch` next to the state change it describes. */
export function eventInsert(
  userId: string,
  type: ShopEventType,
  subject: string,
  data: Record<string, unknown>,
  createdAt = Date.now()
) {
  return db.insert(shopEvents).values({ id: eventId(), userId, type, subject, data, createdAt })
}

/** Write one event on its own and start webhook delivery. Prefer `eventInsert` in a batch when there is a state change. */
export async function recordEvent(userId: string, type: ShopEventType, subject: string, data: Record<string, unknown>) {
  await eventInsert(userId, type, subject, data)
  afterEvents(userId)
}

/**
 * Call after events for an account were committed: delivers them to the account's webhook
 * subscriptions in the background (`waitUntil`), so the response is not held up.
 */
export function afterEvents(userId: string) {
  const job = import("./webhooks").then((m) => m.deliverPending(userId)).catch((err) => console.error("[events] webhook delivery failed", err))
  try {
    waitUntil(job)
  } catch {
    // Outside a request context (scripts, tests): let it run.
  }
}

/* ------------------------------ Reading ------------------------------ */

const toView = (r: typeof shopEvents.$inferSelect): ShopEventView => ({
  seq: r.seq,
  id: r.id,
  type: r.type,
  subject: r.subject,
  data: r.data as Record<string, unknown>,
  createdAt: new Date(r.createdAt).toISOString(),
})

/** The account's latest event position (0 before any event). */
export async function headSeq(userId: string) {
  const row = await db
    .select({ seq: shopEvents.seq })
    .from(shopEvents)
    .where(eq(shopEvents.userId, userId))
    .orderBy(desc(shopEvents.seq))
    .limit(1)
    .get()
  return row?.seq ?? 0
}

export interface ReadEventsInput {
  /** Position to read after. Null means "from now": no events, just the current cursor. */
  afterSeq: number | null
  types?: string[]
  filter?: EventFilter
  limit?: number
  /** Don't return events older than this (MCP Events `maxAgeMs`). */
  maxAgeMs?: number
}

export interface ReadEventsResult {
  events: ShopEventView[]
  cursor: string
  /** The seq the cursor stands for. */
  cursorSeq: number
  hasMore: boolean
  /** True when events after the supplied position were skipped (maxAgeMs floor). */
  truncated: boolean
}

/**
 * MCP Events `maxAgeMs`: replay starts from the later of the cursor and now - maxAgeMs. When the
 * floor skips events after the cursor, `truncated` tells the client there may be a gap.
 */
export async function applyMaxAge(userId: string, after: number, head: number, maxAgeMs?: number | null) {
  if (maxAgeMs == null) return { after, truncated: false }
  const floor = Date.now() - maxAgeMs
  const skipped = await db
    .select({ seq: shopEvents.seq })
    .from(shopEvents)
    .where(and(eq(shopEvents.userId, userId), gt(shopEvents.seq, after), lte(shopEvents.seq, head), sql`${shopEvents.createdAt} < ${floor}`))
    .orderBy(desc(shopEvents.seq))
    .limit(1)
    .get()
  return skipped ? { after: skipped.seq, truncated: true } : { after, truncated: false }
}

/** Cursor-based read shared by `events/poll`, webhook delivery and `GET /api/v1/events`. */
export async function readEvents(userId: string, input: ReadEventsInput): Promise<ReadEventsResult> {
  const head = await headSeq(userId)
  if (input.afterSeq === null) return { events: [], cursor: encodeCursor(head), cursorSeq: head, hasMore: false, truncated: false }
  const limit = Math.min(Math.max(input.limit ?? 50, 1), 200)
  const floored = await applyMaxAge(userId, Math.min(input.afterSeq, head), head, input.maxAgeMs)
  const after = floored.after
  const truncated = floored.truncated
  const types = input.types?.filter(Boolean)
  const rows = await db
    .select()
    .from(shopEvents)
    .where(
      and(
        eq(shopEvents.userId, userId),
        gt(shopEvents.seq, after),
        lte(shopEvents.seq, head),
        types?.length ? inArray(shopEvents.type, types) : undefined,
        input.filter?.subject ? eq(shopEvents.subject, input.filter.subject) : undefined
      )
    )
    .orderBy(asc(shopEvents.seq))
    .limit(limit * 4)
    .all()
  const matched = rows.map(toView).filter((e) => matchesFilter(e, input.filter ?? {}))
  const page = matched.slice(0, limit)
  let hasMore = false
  // With nothing more to read the cursor jumps to the head, so quiet periods still advance it.
  let cursorSeq = head
  if (matched.length > limit) {
    hasMore = true
    cursorSeq = page[page.length - 1]!.seq
  } else if (rows.length === limit * 4) {
    hasMore = true
    cursorSeq = rows[rows.length - 1]!.seq
  }
  return { events: page, cursor: encodeCursor(cursorSeq), cursorSeq, hasMore, truncated }
}

/** Decode a client cursor. Throws `invalid_request` when it isn't one of ours. */
export function cursorToSeq(cursor: string | null | undefined): number | null {
  if (cursor == null) return null
  const seq = decodeCursor(cursor)
  if (seq === null) throw new ShopError("invalid_request", "That cursor isn't valid. Start again with a null cursor.")
  return seq
}
