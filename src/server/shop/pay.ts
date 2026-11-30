import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { paymentMethods } from "@/db/schema"
import { newId, ShopError } from "./errors"

/** Mirchi Pay: the shop's in-house card processor. Only brand, last4 and expiry are ever stored. */

export interface CardInput {
  number: string
  expMonth: number
  expYear: number
  cvc: string
  /** Keep this card on the account for next time. */
  save?: boolean
}

export type CardPayment =
  | { type: "card"; card: CardInput }
  | { type: "card"; paymentMethodId: string }

export interface ChargedCard {
  brand: "Visa" | "Mastercard"
  last4: string
  expMonth: number
  expYear: number
}

function luhn(digits: string) {
  let sum = 0
  let alt = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48
    if (alt) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
    alt = !alt
  }
  return sum % 10 === 0
}

function checkExpiry(month: number, year: number) {
  const y = year < 100 ? 2000 + year : year
  if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(y) || y > 2100)
    throw new ShopError("payment_declined", "Your card's expiration date is incorrect.")
  const now = new Date()
  if (y < now.getFullYear() || (y === now.getFullYear() && month < now.getMonth() + 1))
    throw new ShopError("payment_declined", "Your card has expired.")
  return y
}

/** Validate and authorise a card with Mirchi Pay. Throws a 402 `payment_declined` ShopError when it fails. */
export function authorizeCard(card: CardInput): ChargedCard {
  const digits = card.number.split(" ").join("").split("-").join("")
  if (!/^\d{12,19}$/.test(digits) || !luhn(digits))
    throw new ShopError("payment_declined", "Your card number is incorrect.")
  const expYear = checkExpiry(card.expMonth, card.expYear)
  if (!/^\d{3}$/.test(card.cvc))
    throw new ShopError("payment_declined", "Your card's security code is incorrect.")
  const base = { last4: digits.slice(-4), expMonth: card.expMonth, expYear }
  switch (digits) {
    case "4242424242424242":
      return { brand: "Visa", ...base }
    case "5555555555554444":
      return { brand: "Mastercard", ...base }
    case "4000000000009995":
      throw new ShopError("payment_declined", "Your card has insufficient funds.")
    default:
      // includes 4000 0000 0000 0002 and every other number
      throw new ShopError("payment_declined", "Your card was declined.")
  }
}

/**
 * Mirchi Pay takes a moment to answer, like a real card network: 3-4 seconds,
 * for approvals and declines alike. Applies to every door (web, REST, MCP, WebMCP).
 */
export function paymentProcessingDelay() {
  const ms = 3000 + Math.floor(Math.random() * 1000)
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}

/** Charge a new or saved card. Saves it when `save` was requested and the charge went through. */
export async function chargeCardPayment(userId: string, payment: CardPayment): Promise<ChargedCard> {
  await paymentProcessingDelay()
  if ("paymentMethodId" in payment) {
    const pm = await db
      .select()
      .from(paymentMethods)
      .where(and(eq(paymentMethods.id, payment.paymentMethodId), eq(paymentMethods.userId, userId)))
      .get()
    if (!pm) throw new ShopError("not_found", "That saved card couldn't be found.")
    checkExpiry(pm.expMonth, pm.expYear)
    return {
      brand: pm.brand as ChargedCard["brand"],
      last4: pm.last4,
      expMonth: pm.expMonth,
      expYear: pm.expYear,
    }
  }
  const charged = authorizeCard(payment.card)
  if (payment.card.save) await saveCard(userId, charged)
  return charged
}

export async function saveCard(userId: string, c: ChargedCard) {
  const existing = await db.select().from(paymentMethods).where(eq(paymentMethods.userId, userId)).all()
  const dup = existing.find(
    (p) => p.last4 === c.last4 && p.brand === c.brand && p.expMonth === c.expMonth && p.expYear === c.expYear
  )
  if (dup) return dup.id
  const id = newId()
  await db.insert(paymentMethods).values({
    id,
    userId,
    brand: c.brand,
    last4: c.last4,
    expMonth: c.expMonth,
    expYear: c.expYear,
    isDefault: existing.length === 0,
  })
  return id
}

export const cardLabel = (c: { brand: string; last4: string }) => `${c.brand} •••• ${c.last4}`
