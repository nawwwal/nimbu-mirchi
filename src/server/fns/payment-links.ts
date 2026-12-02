import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { requireWebUser } from "../http/fn"
import { formatMoney } from "../shop/money"
import { tracked } from "../shop/activity"
import * as links from "../shop/payment-links"
import { createRazorpayOrder, razorpayPrefill } from "../shop/razorpay"
import { getWallet } from "../shop/wallet"
import { ShopError } from "../shop/errors"
import { paymentInput } from "../shop/schemas"

const idInput = z.object({ id: z.string().min(1).max(64) })

/** Everything the /pay page needs. Links are private to their account: anyone else learns only that. */
export const getPaymentRequest = createServerFn({ method: "GET" })
  .inputValidator(idInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    try {
      const link = await links.getPaymentLink(user.id, data.id)
      const wallet = await getWallet(user.id, 1)
      return { state: "found" as const, link, walletBalance: wallet.balance }
    } catch (e) {
      if (!(e instanceof ShopError && e.code === "not_found")) throw e
      if (await links.paymentLinkExists(data.id)) return { state: "other_account" as const }
      return { state: "not_found" as const }
    }
  })

export const startPaymentRequest = createServerFn({ method: "POST" })
  .inputValidator(idInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    const link = await links.getPaymentLink(user.id, data.id)
    if (link.status !== "open") throw new ShopError("conflict", "This payment request is no longer waiting for payment.")
    const order = await createRazorpayOrder(link.total, `nm-link-${Date.now()}`, { customer: user.email, paymentLink: link.id })
    return { ...order, ...(await razorpayPrefill(user)) }
  })

export const payPaymentRequest = createServerFn({ method: "POST" })
  .inputValidator(idInput.extend({ payment: paymentInput }))
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return tracked(
      {
        userId: user.id,
        channel: "web",
        action: "payment_link.pay",
        input: data,
        verb: "pay a payment request",
        ok: ({ link, order }) =>
          `Paid ${link.agent ? `${link.agent}'s` : "a"} payment request · ${formatMoney(link.total)} ${order.paidWith === "wallet" ? "from wallet" : `with ${order.payment}`} · order ${order.number}`,
      },
      () => links.payPaymentLink(user.id, data.id, data.payment)
    )
  })

export const declinePaymentRequest = createServerFn({ method: "POST" })
  .inputValidator(idInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return tracked(
      {
        userId: user.id,
        channel: "web",
        action: "payment_link.decline",
        input: data,
        verb: "decline a payment request",
        ok: (link) => `Declined ${link.agent ? `${link.agent}'s` : "a"} payment request · ${formatMoney(link.total)}`,
      },
      () => links.declinePaymentLink(user.id, data.id)
    )
  })

export const listPaymentRequests = createServerFn({ method: "GET" }).handler(async () => {
  const { user } = await requireWebUser()
  return links.listPaymentLinks(user.id, { limit: 20 })
})
