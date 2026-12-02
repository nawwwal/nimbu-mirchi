import { createServerFn } from "@tanstack/react-start"
import { requireWebUser } from "../http/fn"
import { summarize, tracked } from "../shop/activity"
import { z } from "zod"
import { topUpInput } from "../shop/schemas"
import { createRazorpayOrder, razorpayPrefill } from "../shop/razorpay"
import * as wallet from "../shop/wallet"

export const getWallet = createServerFn({ method: "GET" }).handler(async () => {
  const { user } = await requireWebUser()
  return wallet.getWallet(user.id)
})

export const startTopUp = createServerFn({ method: "POST" })
  .inputValidator(z.object({ amount: topUpInput.shape.amount }))
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    const order = await createRazorpayOrder(data.amount, `nm-topup-${Date.now()}`, { customer: user.email, purpose: "wallet top-up" })
    return { ...order, ...(await razorpayPrefill(user)) }
  })

/** amount in paise (₹100 to ₹50,000), paid through Razorpay. */
export const topUpWallet = createServerFn({ method: "POST" })
  .inputValidator(topUpInput)
  .handler(async ({ data }) => {
    const { actor } = await requireWebUser()
    return tracked(
      { userId: actor.userId, channel: "web", action: "wallet.topup", input: data, verb: "add funds to the wallet", ok: () => summarize("top_up_wallet", { input: { amount: data.amount } }) },
      () => wallet.topUpWallet(actor, data.amount, data.razorpay)
    )
  })
