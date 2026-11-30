import { createServerFn } from "@tanstack/react-start"
import { env } from "cloudflare:workers"
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/db"
import { activityLog, visitLog } from "@/db/schema"
import { ShopError } from "../shop/errors"

function checkKey(key: string | undefined) {
  const expected = (env as unknown as Record<string, string | undefined>).VISITS_KEY
  if (!expected) {
    if (import.meta.env.DEV) return
    throw new ShopError("forbidden", "This page isn't available.")
  }
  if (key !== expected) throw new ShopError("forbidden", "This page isn't available.")
}

const DAY = 24 * 60 * 60 * 1000

export const listVisitors = createServerFn({ method: "GET" })
  .inputValidator(z.object({ key: z.string().max(200).optional(), everyone: z.boolean().optional(), days: z.number().int().min(1).max(30).optional() }))
  .handler(async ({ data }) => {
    checkKey(data.key)
    const since = Date.now() - (data.days ?? 7) * DAY
    const rows = await db
      .select({
        visitor: visitLog.visitor,
        first: sql<number>`min(${visitLog.createdAt})`,
        last: sql<number>`max(${visitLog.createdAt})`,
        steps: sql<number>`count(*)`,
        errors: sql<number>`sum(case when ${visitLog.status} >= 400 then 1 else 0 end)`,
        agent: sql<string | null>`max(${visitLog.agentLabel})`,
        isAgent: sql<number>`max(${visitLog.isAgent})`,
        channels: sql<string>`group_concat(distinct ${visitLog.channel})`,
        userId: sql<string | null>`max(${visitLog.userId})`,
        country: sql<string | null>`max(${visitLog.country})`,
        userAgent: sql<string | null>`max(${visitLog.userAgent})`,
      })
      .from(visitLog)
      .where(gte(visitLog.createdAt, since))
      .groupBy(visitLog.visitor)
      .having(data.everyone ? undefined : sql`max(${visitLog.isAgent}) = 1`)
      .orderBy(desc(sql`max(${visitLog.createdAt})`))
      .limit(200)
      .all()
    const users = [...new Set(rows.map((r) => r.userId).filter((u): u is string => !!u))]
    const checkouts = users.length
      ? await db
          .select({ userId: activityLog.userId, outcome: activityLog.outcome, createdAt: activityLog.createdAt, summary: activityLog.summary })
          .from(activityLog)
          .where(and(inArray(activityLog.userId, users), gte(activityLog.createdAt, since), sql`${activityLog.action} in ('checkout', 'POST /api/v1/checkout', 'pay_payment_link', 'payment_link.pay')`))
          .orderBy(desc(activityLog.seq))
          .all()
      : []
    return rows.map((r) => {
      const c = r.userId ? checkouts.find((x) => x.userId === r.userId && x.createdAt >= r.first - 60_000 && x.createdAt <= r.last + 300_000) : undefined
      return { ...r, isAgent: !!r.isAgent, checkout: c ? { ok: c.outcome === "ok", summary: c.summary } : null }
    })
  })

export const visitorSteps = createServerFn({ method: "GET" })
  .inputValidator(z.object({ key: z.string().max(200).optional(), visitor: z.string().max(40) }))
  .handler(async ({ data }) => {
    checkKey(data.key)
    const steps = await db.select().from(visitLog).where(eq(visitLog.visitor, data.visitor)).orderBy(visitLog.seq).limit(500).all()
    if (!steps.length) return { steps: [], actions: [] }
    const users = [...new Set(steps.map((s) => s.userId).filter((u): u is string => !!u))]
    const first = steps[0]!.createdAt
    const last = steps[steps.length - 1]!.createdAt
    const actions = users.length
      ? await db
          .select({ seq: activityLog.seq, createdAt: activityLog.createdAt, channel: activityLog.channel, actorName: activityLog.actorName, action: activityLog.action, summary: activityLog.summary, outcome: activityLog.outcome, errorMessage: activityLog.errorMessage })
          .from(activityLog)
          .where(and(inArray(activityLog.userId, users), gte(activityLog.createdAt, first - 60_000), lte(activityLog.createdAt, last + 300_000)))
          .orderBy(activityLog.seq)
          .limit(500)
          .all()
      : []
    return { steps, actions }
  })
