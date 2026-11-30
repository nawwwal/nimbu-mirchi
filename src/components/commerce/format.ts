/** Small helpers shared by the commerce screens. */

/** Turn a thrown server-function error into a sentence a customer can read. */
export function errMsg(e: unknown, fallback = "Something went wrong. Please try again."): string {
  const raw = e instanceof Error ? e.message : typeof e === "string" ? e : ""
  if (!raw) return fallback
  // Zod failures arrive as a JSON array of issues.
  if (raw.trim().startsWith("[")) {
    try {
      const issues = JSON.parse(raw) as Array<{ message?: string }>
      const first = issues.find((i) => i?.message)?.message
      if (first) return first
    } catch {
      /* fall through */
    }
    return fallback
  }
  return raw
}

/** Only same-origin relative paths are allowed as post-sign-in destinations. */
export function safeRedirect(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined
  if (value.length > 2048) return undefined
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return undefined
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return undefined
  return value
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) {
  return new Date(iso).toLocaleDateString("en-IN", opts)
}
export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}

export function optionsLabel(options: Record<string, string>) {
  return Object.values(options).filter(Boolean).join(" / ")
}

/* ------------------------------- Cards ------------------------------- */

export type CardBrand = "Visa" | "Mastercard" | "American Express" | "Discover" | null

export function detectBrand(digits: string): CardBrand {
  if (/^4/.test(digits)) return "Visa"
  if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return "Mastercard"
  if (/^3[47]/.test(digits)) return "American Express"
  if (/^(6011|65|64[4-9])/.test(digits)) return "Discover"
  return null
}

export function formatCardNumber(raw: string) {
  const digits = raw.replace(/\D/g, "").slice(0, 19)
  return digits.replace(/(.{4})/g, "$1 ").trim()
}

export function formatExpiry(raw: string, prev = "") {
  let digits = raw.replace(/\D/g, "").slice(0, 4)
  // typing "4" means April is not possible as "4", so prefix a zero for 2-9
  if (digits.length === 1 && Number(digits) > 1) digits = `0${digits}`
  const deleting = raw.length < prev.length
  if (digits.length < 2) return digits
  if (digits.length === 2 && deleting) return digits
  return `${digits.slice(0, 2)} / ${digits.slice(2)}`
}

export interface CardState {
  number: string
  exp: string
  cvc: string
  save: boolean
}
export const emptyCard: CardState = { number: "", exp: "", cvc: "", save: false }

export type CardErrors = Partial<Record<"number" | "exp" | "cvc", string>>

export function parseCard(c: CardState) {
  const errors: CardErrors = {}
  const digits = c.number.replace(/\D/g, "")
  if (digits.length < 13) errors.number = "Enter your full card number."
  const m = /^(\d{2}) \/ (\d{2})$/.exec(c.exp)
  let expMonth = 0
  let expYear = 0
  if (!m) errors.exp = "Enter an expiry date as MM / YY."
  else {
    expMonth = Number(m[1])
    expYear = 2000 + Number(m[2])
    if (expMonth < 1 || expMonth > 12) errors.exp = "Enter a valid month."
  }
  if (!/^\d{3,4}$/.test(c.cvc)) errors.cvc = "Enter the 3-digit security code."
  if (Object.keys(errors).length) return { ok: false as const, errors }
  return { ok: true as const, card: { number: digits, expMonth, expYear, cvc: c.cvc, save: c.save } }
}

export function cardLabel(brand: string, last4: string) {
  return `${brand} ending ${last4}`
}
