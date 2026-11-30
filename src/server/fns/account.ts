import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { requireWebUser } from "../http/fn"
import * as account from "../shop/account"
import { latestAppByActor } from "../shop/activity"
import * as agents from "../shop/agents"
import { addressInput, agentLimitsInput } from "../shop/schemas"

const idInput = z.object({ id: z.string().min(1) })

export const listAddresses = createServerFn({ method: "GET" }).handler(async () => {
  const { user } = await requireWebUser()
  return account.listAddresses(user.id)
})

export const addAddress = createServerFn({ method: "POST" })
  .inputValidator(addressInput.extend({ isDefault: z.boolean().optional() }))
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return account.addAddress(user.id, { ...data, line2: data.line2 ?? null, phone: data.phone ?? null })
  })

export const deleteAddress = createServerFn({ method: "POST" })
  .inputValidator(idInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return account.deleteAddress(user.id, data.id)
  })

export const setDefaultAddress = createServerFn({ method: "POST" })
  .inputValidator(idInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return account.setDefaultAddress(user.id, data.id)
  })

export const listPaymentMethods = createServerFn({ method: "GET" }).handler(async () => {
  const { user } = await requireWebUser()
  return account.listPaymentMethods(user.id)
})

export const deletePaymentMethod = createServerFn({ method: "POST" })
  .inputValidator(idInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return account.deletePaymentMethod(user.id, data.id)
  })

export const setDefaultPaymentMethod = createServerFn({ method: "POST" })
  .inputValidator(idInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return account.setDefaultPaymentMethod(user.id, data.id)
  })

/** Connected agents (API keys and OAuth clients) with spend this month. */
export const listAgents = createServerFn({ method: "GET" }).handler(async () => {
  const { user } = await requireWebUser()
  const [list, apps] = await Promise.all([agents.listAgents(user.id), latestAppByActor(user.id)])
  // `app` is the product last seen behind this agent or key (Claude Code, Cursor, a script...), for its logo.
  return list.map((a) => ({ ...a, app: apps.get(a.clientId) ?? null }))
})

/** Limits are paise; null clears a limit. */
export const setAgentLimits = createServerFn({ method: "POST" })
  .inputValidator(idInput.extend({ limits: agentLimitsInput }))
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return agents.setAgentLimits(user.id, data.id, data.limits)
  })

export const disconnectAgent = createServerFn({ method: "POST" })
  .inputValidator(idInput)
  .handler(async ({ data }) => {
    const { user } = await requireWebUser()
    return agents.disconnectAgent(user.id, data.id)
  })
