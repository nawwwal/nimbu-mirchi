import { createServerFn } from "@tanstack/react-start"
import { requireWebUser } from "../http/fn"
import { summarize, tracked } from "../shop/activity"
import { topUpInput } from "../shop/schemas"
import * as wallet from "../shop/wallet"

export const getWallet = createServerFn({ method: "GET" }).handler(async () => {
  const { user } = await requireWebUser()
  return wallet.getWallet(user.id)
})

/** amount in paise (₹100 to ₹50,000). */
export const topUpWallet = createServerFn({ method: "POST" })
  .inputValidator(topUpInput)
  .handler(async ({ data }) => {
    const { actor } = await requireWebUser()
    return tracked(
      { userId: actor.userId, channel: "web", action: "wallet.topup", input: data, verb: "add funds to the wallet", ok: () => summarize("top_up_wallet", { input: { amount: data.amount } }) },
      () => wallet.topUpWallet(actor, data.amount, data.payment)
    )
  })
