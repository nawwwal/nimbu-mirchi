import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { requireWebUser } from "../http/fn"
import { summarize, tracked } from "../shop/activity"
import * as orders from "../shop/orders"
import { refundRequestInput } from "../shop/schemas"

const numberInput = z.object({ number: z.string().min(1).max(20) })

export const getOrder = createServerFn({ method: "GET" })
  .inputValidator(numberInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return orders.getOrder(user.id, data.number)
  })

export const cancelOrder = createServerFn({ method: "POST" })
  .inputValidator(numberInput)
  .handler(async ({ data }) => {
    const { actor } = await requireWebUser()
    return tracked(
      { userId: actor.userId, channel: "web", action: "order.cancel", input: data, verb: `cancel order ${data.number}`, ok: (o) => summarize("cancel_order", { input: { order_number: data.number }, data: o }) },
      () => orders.cancelOrder(actor, data.number)
    )
  })

export const requestRefund = createServerFn({ method: "POST" })
  .inputValidator(numberInput.extend(refundRequestInput.shape))
  .handler(async ({ data }) => {
    const { actor } = await requireWebUser()
    return tracked(
      { userId: actor.userId, channel: "web", action: "order.refund_request", input: data, verb: `ask for a refund on order ${data.number}`, ok: (o) => summarize("request_refund", { input: { order_number: data.number, sku: data.sku }, data: o }) },
      () => orders.requestRefund(actor, data.number, { sku: data.sku, reason: data.reason })
    )
  })
