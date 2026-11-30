import { env } from "cloudflare:workers"
import { ShopError } from "./errors"

const API = "https://api.razorpay.com/v1"

interface RazorpayKeys {
  keyId: string
  keySecret: string
}

function keys(): RazorpayKeys | null {
  const vars = env as unknown as Record<string, string | undefined>
  const keyId = vars.RAZORPAY_KEY_ID?.trim()
  const keySecret = vars.RAZORPAY_KEY_SECRET?.trim()
  if (!keyId || !keySecret) return null
  if (!keyId.startsWith("rzp_test_")) return null
  return { keyId, keySecret }
}

export const razorpayEnabled = () => keys() !== null

function requireKeys() {
  const k = keys()
  if (!k) throw new ShopError("invalid_request", "Online payments are not available right now. Pay from your wallet or with a saved card.")
  return k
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

export async function verifyRazorpayPayment(proof: RazorpayProof, expectedAmount: number) {
  const k = requireKeys()
  const expected = await hmacHex(k.keySecret, `${proof.orderId}|${proof.paymentId}`)
  if (expected !== proof.signature)
    throw new ShopError("payment_declined", "We couldn't confirm this payment with Razorpay. If money left your account, it will be refunded automatically.")
  const p = await call<RazorpayPayment>(k, "GET", `/payments/${encodeURIComponent(proof.paymentId)}`)
  if (p.order_id !== proof.orderId)
    throw new ShopError("payment_declined", "This payment belongs to a different order.")
  if (p.amount !== expectedAmount)
    throw new ShopError("payment_declined", "Your bag changed while you were paying, so the amounts no longer match. If money left your account, it will be refunded automatically.")
  if (p.status === "authorized") await call(k, "POST", `/payments/${encodeURIComponent(p.id)}/capture`, { amount: p.amount, currency: "INR" })
  else if (p.status !== "captured") throw new ShopError("payment_declined", `Razorpay reports this payment as ${p.status}.`)
  const method = METHOD_LABEL[p.method] ?? p.method
  const detail = p.card?.last4 ? `${p.card.network ?? "Card"} ${p.card.last4}` : p.vpa ?? p.bank ?? p.wallet ?? ""
  return { brand: `Razorpay ${method}`, reference: detail ? `${detail} · ${p.id}` : p.id, paymentId: p.id }
}

export async function refundRazorpayPayment(reference: string, amount: number) {
  const paymentId = /pay_[A-Za-z0-9]+/.exec(reference)?.[0]
  if (!paymentId) throw new ShopError("conflict", "We couldn't find the Razorpay payment for this order.")
  const k = requireKeys()
  await call(k, "POST", `/payments/${paymentId}/refund`, { amount })
}
