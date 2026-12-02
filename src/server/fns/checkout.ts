import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { requireWebUser, webCartOwner } from "../http/fn"
import { summarize, tracked } from "../shop/activity"
import * as checkout from "../shop/checkout"
import { checkoutInput, shippingMethodInput } from "../shop/schemas"
import { ShopError } from "../shop/errors"
import { createRazorpayOrder, razorpayPrefill, razorpayStatus, RAZORPAY_OFF } from "../shop/razorpay"

/** Itemised quote with every shipping option. Pass `shippingMethod` to also get `selected`. */
export const getQuote = createServerFn({ method: "POST" })
  .inputValidator(z.object({ shippingMethod: shippingMethodInput.optional() }))
  .handler(async ({ data }) => checkout.getQuote(await webCartOwner(), data.shippingMethod))

/** Places the order. Throws a ShopError (message is customer-safe) when payment is declined, stock ran out, etc. */
export const placeOrder = createServerFn({ method: "POST" })
  .inputValidator(checkoutInput)
  .handler(async ({ data }) => {
    const { actor } = await requireWebUser()
    return tracked(
      { userId: actor.userId, channel: "web", action: "checkout", input: data, verb: "check out", ok: (order) => summarize("checkout", { data: order }) },
      () => checkout.checkout(actor, data)
    )
  })

export const onlinePayments = createServerFn({ method: "GET" }).handler(async () => {
  const status = razorpayStatus()
  return status === "ready" ? { enabled: true as const, reason: null } : { enabled: false as const, reason: RAZORPAY_OFF[status] }
})

export const startOnlinePayment = createServerFn({ method: "POST" })
  .inputValidator(z.object({ shippingMethod: shippingMethodInput }))
  .handler(async ({ data }) => {
    const { actor, user } = await requireWebUser()
    const quote = await checkout.getQuote({ userId: actor.userId }, data.shippingMethod)
    if (!quote.lines.length) throw new ShopError("invalid_request", "Your bag is empty.")
    if (quote.hasIssues) throw new ShopError("out_of_stock", "An item in your bag is no longer available in the quantity you chose.")
    const total = quote.selected!.total
    const order = await createRazorpayOrder(total, `nm-${Date.now()}`, { customer: user.email, items: String(quote.itemCount) })
    return { ...order, ...(await razorpayPrefill(user)) }
  })
