/**
 * MCP Tasks extension (`io.modelcontextprotocol/tasks`, spec revision 2026-07-28) for payment links.
 * A task is a payment link created with a task id; its state lives in D1 (`payment_links`), so any
 * stateless request can answer `tasks/get`. SERVER-ONLY.
 */
import { getOrder, toPaymentLinkView } from "@/server/shop"
import type { paymentLinks } from "@/db/schema"
import { orderData, orderText, paymentLinkData } from "./tools"

export const TASKS_EXTENSION = "io.modelcontextprotocol/tasks"

/** How long the task (and its result) can be fetched, from creation. The link itself expires after 30 minutes. */
export const TASK_TTL_MS = 24 * 60 * 60_000
export const TASK_POLL_INTERVAL_MS = 2000

/** JSON-RPC errors a payment-link task fails with (implementation-defined range -32000 to -32019). */
export const TASK_ERRORS = {
  declined: { code: -32001, message: "The account owner declined this payment." },
  expired: { code: -32002, message: "The payment link expired before the account owner paid." },
} as const

type LinkRow = typeof paymentLinks.$inferSelect

/** The DetailedTask for a payment link: working, completed (result = the order), failed or cancelled. */
export async function taskFromLink(r: LinkRow, origin: string): Promise<Record<string, unknown>> {
  const base = {
    taskId: r.taskId!,
    createdAt: new Date(r.createdAt).toISOString(),
    lastUpdatedAt: new Date(r.updatedAt).toISOString(),
    ttlMs: TASK_TTL_MS,
    pollIntervalMs: TASK_POLL_INTERVAL_MS,
  }
  switch (r.status) {
    case "paid": {
      const order = await getOrder(r.userId, r.orderNumber!)
      return {
        ...base,
        status: "completed",
        statusMessage: `Paid. Order ${order.number} has been placed.`,
        result: {
          content: [{ type: "text", text: `The account owner paid. Order placed.\n${orderText(order)}` }],
          structuredContent: { ...orderData(order, origin), paymentLinkId: r.id },
          isError: false,
        },
      }
    }
    case "declined":
    case "expired": {
      const e = TASK_ERRORS[r.status]
      return {
        ...base,
        status: "failed",
        statusMessage: e.message,
        error: { ...e, data: { paymentLinkId: r.id, status: r.status } },
      }
    }
    case "cancelled":
      return { ...base, status: "cancelled", statusMessage: "The payment link was cancelled. Nothing was charged." }
    default: {
      const link = toPaymentLinkView(r)
      return {
        ...base,
        status: "working",
        statusMessage: "Waiting for the account owner to pay",
        _meta: { "shop.nimbumirchi/paymentLink": { id: link.id, url: paymentLinkData(link, origin).url, expiresAt: link.expiresAt, total: link.total } },
      }
    }
  }
}
