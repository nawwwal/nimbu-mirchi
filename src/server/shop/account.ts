import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { addresses } from "@/db/schema"
import { newId, ShopError } from "./errors"
import type { Address, ShippingAddress } from "./types"

/* ----------------------------- Addresses ----------------------------- */

const toAddress = (a: typeof addresses.$inferSelect): Address => ({
  id: a.id,
  fullName: a.fullName,
  line1: a.line1,
  line2: a.line2,
  city: a.city,
  region: a.region,
  postalCode: a.postalCode,
  country: a.country,
  phone: a.phone,
  isDefault: a.isDefault,
})

export async function listAddresses(userId: string) {
  const rows = await db.select().from(addresses).where(eq(addresses.userId, userId)).all()
  return rows
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.createdAt - b.createdAt)
    .map(toAddress)
}

export async function getAddress(userId: string, id: string) {
  const a = await db
    .select()
    .from(addresses)
    .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
    .get()
  if (!a) throw new ShopError("not_found", "That address couldn't be found.")
  return toAddress(a)
}

export async function addAddress(
  userId: string,
  input: ShippingAddress & { isDefault?: boolean }
) {
  const existing = await db.select().from(addresses).where(eq(addresses.userId, userId)).all()
  if (existing.length >= 20)
    throw new ShopError("conflict", "You can save up to 20 addresses. Remove one first.")
  const id = newId()
  const makeDefault = input.isDefault || existing.length === 0
  if (makeDefault) await db.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId))
  await db.insert(addresses).values({
    id,
    userId,
    fullName: input.fullName,
    line1: input.line1,
    line2: input.line2 ?? null,
    city: input.city,
    region: input.region,
    postalCode: input.postalCode,
    country: input.country,
    phone: input.phone ?? null,
    isDefault: makeDefault,
  })
  return getAddress(userId, id)
}

export async function deleteAddress(userId: string, id: string) {
  const a = await getAddress(userId, id)
  await db.delete(addresses).where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
  if (a.isDefault) {
    const next = (await listAddresses(userId))[0]
    if (next) await db.update(addresses).set({ isDefault: true }).where(eq(addresses.id, next.id))
  }
  return { ok: true as const }
}

export async function setDefaultAddress(userId: string, id: string) {
  await getAddress(userId, id)
  await db.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId))
  await db.update(addresses).set({ isDefault: true }).where(eq(addresses.id, id))
  return listAddresses(userId)
}
