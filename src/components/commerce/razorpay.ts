export interface RazorpayProof {
  orderId: string
  paymentId: string
  signature: string
}

interface RazorpayResponse {
  razorpay_order_id: string
  razorpay_payment_id: string
  razorpay_signature: string
}

interface RazorpayInstance {
  open: () => void
  on: (event: "payment.failed", cb: (r: { error: { description?: string } }) => void) => void
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance
  }
}

const OPEN_FAILED = "We couldn't open the payment window. Check your connection and try again."

let script: Promise<void> | null = null
export function loadRazorpay() {
  script ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement("script")
    el.src = "https://checkout.razorpay.com/v1/checkout.js"
    el.onload = () => resolve()
    el.onerror = () => {
      script = null
      el.remove()
      reject(new Error(OPEN_FAILED))
    }
    document.head.appendChild(el)
  })
  return script
}

export class PaymentCancelled extends Error {}

interface Started {
  keyId: string
  orderId: string
  amount: number
  currency: string
  name: string
  email: string
  contact: string
}

export function openRazorpay(started: Started, description: string, onFailedAttempt: (message: string) => void) {
  return new Promise<RazorpayProof>((resolve, reject) => {
    if (!window.Razorpay) {
      reject(new Error(OPEN_FAILED))
      return
    }
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--color-clay").trim()
    const rzp = new window.Razorpay({
      key: started.keyId,
      order_id: started.orderId,
      amount: started.amount,
      currency: started.currency,
      name: "Nimbu Mirchi",
      description,
      prefill: { name: started.name, email: started.email, contact: started.contact || undefined },
      theme: { color: accent || undefined },
      modal: { ondismiss: () => reject(new PaymentCancelled("Payment cancelled. Nothing was charged.")) },
      handler: (res: RazorpayResponse) =>
        resolve({ orderId: res.razorpay_order_id, paymentId: res.razorpay_payment_id, signature: res.razorpay_signature }),
    })
    rzp.on("payment.failed", (r) => onFailedAttempt(r.error.description || "The payment failed. Try another method."))
    rzp.open()
  })
}
