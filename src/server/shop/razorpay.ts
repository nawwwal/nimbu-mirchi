import { env } from "cloudflare:workers"
import { db } from "@/db"
import { razorpayPayments } from "@/db/schema"
import { listAddresses } from "./account"
import { ShopError } from "./errors"

const API = "https://api.razorpay.com/v1"

interface RazorpayKeys {
  keyId: string
  keySecret: string
}

export type RazorpayStatus = "ready" | "missing" | "live_key"

function read() {
  const vars = env as unknown as Record<string, string | undefined>
  return { keyId: vars.RAZORPAY_KEY_ID?.trim() ?? "", keySecret: vars.RAZORPAY_KEY_SECRET?.trim() ?? "" }
}

export function razorpayStatus(): RazorpayStatus {
  const { keyId, keySecret } = read()
  if (!keyId || !keySecret) return "missing"
  return keyId.startsWith("rzp_test_") ? "ready" : "live_key"
}

export const RAZORPAY_OFF: Record<Exclude<RazorpayStatus, "ready">, string> = {
  missing: "Card and UPI payments are off: Razorpay test keys are not set.",
  live_key: "Card and UPI payments are off: only Razorpay test keys (rzp_test_…) are accepted.",
}

function requireKeys(): RazorpayKeys {
  const status = razorpayStatus()
  if (status !== "ready") throw new ShopError("invalid_request", RAZORPAY_OFF[status])
  return read()
}

async function call<T>(k: RazorpayKeys, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Basic ${btoa(`${k.keyId}:${k.keySecret}`)}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ShopError("payment_declined", "We couldn't reach the payment gateway. Please try again in a minute.")
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: { description?: string } }
  if (res.status === 401) throw new ShopError("payment_declined", "Razorpay didn't accept the store's test keys, so nothing was charged. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.")
  if (!res.ok) throw new ShopError("payment_declined", data.error?.description || "The payment gateway refused the request.")
  return data
}

export async function createRazorpayOrder(amount: number, receipt: string, notes: Record<string, string>) {
  const k = requireKeys()
  const order = await call<{ id: string; amount: number; currency: string }>(k, "POST", "/orders", {
    amount,
    currency: "INR",
    receipt,
    notes,
  })
  return { keyId: k.keyId, orderId: order.id, amount: order.amount, currency: order.currency }
}

export async function razorpayPrefill(user: { id: string; name: string; email: string }) {
  const phone = (await listAddresses(user.id)).find((a) => a.phone)?.phone
  return { name: user.name, email: user.email, contact: phone ? `+91${phone}` : "" }
}

export interface RazorpayProof {
  orderId: string
  paymentId: string
  signature: string
}

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

interface RazorpayPayment {
  id: string
  order_id: string
  amount: number
  status: string
  method: string
  card?: { network?: string; last4?: string }
  vpa?: string
  bank?: string
  wallet?: string
}

const METHOD_LABEL: Record<string, string> = { upi: "UPI", card: "card", netbanking: "netbanking", wallet: "wallet", emi: "EMI", paylater: "Pay Later" }

export async function verifyRazorpayPayment(proof: RazorpayProof, expectedAmount: number, use: { userId: string; purpose: "order" | "topup" }) {
  const k = requireKeys()
  const expected = await hmacHex(k.keySecret, `${proof.orderId}|${proof.paymentId}`)
  if (expected !== proof.signature)
    throw new ShopError("payment_declined", `We couldn't confirm payment ${proof.paymentId} with Razorpay, so no order was placed. If money left your account, contact the store with this payment id.`)
  const p = await call<RazorpayPayment>(k, "GET", `/payments/${encodeURIComponent(proof.paymentId)}`)
  if (p.order_id !== proof.orderId)
    throw new ShopError("payment_declined", "This payment belongs to a different order.")
  if (p.amount !== expectedAmount) {
    if (p.status === "captured") await refundRazorpayPayment(p.id, p.amount)
    throw new ShopError("payment_declined", "Your bag changed while you were paying and the amounts no longer match, so no order was placed. Any money taken goes back to you through Razorpay.")
  }
  if (p.status === "authorized") await call(k, "POST", `/payments/${encodeURIComponent(p.id)}/capture`, { amount: p.amount, currency: "INR" })
  else if (p.status !== "captured") throw new ShopError("payment_declined", `Razorpay reports this payment as ${p.status}.`)
  const claimed = await db
    .insert(razorpayPayments)
    .values({ paymentId: p.id, userId: use.userId, purpose: use.purpose, amount: p.amount })
    .onConflictDoNothing()
    .returning({ paymentId: razorpayPayments.paymentId })
  if (!claimed.length) throw new ShopError("conflict", "This payment has already been used.")
  const method = METHOD_LABEL[p.method] ?? p.method
  const detail = p.card?.last4 ? `${p.card.network ?? "Card"} ${p.card.last4}` : p.vpa ?? p.bank ?? p.wallet ?? ""
  return { brand: `Razorpay ${method}`, reference: detail ? `${detail} · ${p.id}` : p.id, paymentId: p.id }
}

export async function refundRazorpayPayment(paymentId: string, amount: number) {
  try {
    await call(requireKeys(), "POST", `/payments/${encodeURIComponent(paymentId)}/refund`, { amount, speed: "normal" })
  } catch {
    throw new ShopError("conflict", `Your payment ${paymentId} went through but we couldn't finish, and the automatic refund failed too. Contact the store with this payment id.`)
  }
}
