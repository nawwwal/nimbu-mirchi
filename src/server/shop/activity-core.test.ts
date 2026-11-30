import { describe, expect, it } from "vitest"
import { failureReason, matchApiRoute, maskSecretsInText, redact, serializeInput, summarize } from "./activity-core"

describe("redaction", () => {
  it("never keeps passwords, codes, tokens, keys or secrets", () => {
    const out = redact({
      email: "a@b.co",
      password: "hunter2",
      currentPassword: "x",
      newPassword: "y",
      code: "123456",
      totp: "654321",
      access_token: "abc",
      refresh_token: "def",
      callbackSecret: "whsec_abc",
      apiKey: "pk_live_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      headers: { Authorization: "Bearer abcdefghijklmnop", cookie: "pb_session=zzz" },
      code_verifier: "v",
    }) as Record<string, any>
    expect(out.email).toBe("a@b.co")
    for (const k of ["password", "currentPassword", "newPassword", "code", "totp", "access_token", "refresh_token", "callbackSecret", "apiKey", "code_verifier"]) expect(out[k]).toBe("[redacted]")
    expect(out.headers.Authorization).toBe("[redacted]")
    expect(out.headers.cookie).toBe("[redacted]")
  })

  it("keeps only last4 of a card and drops the CVC", () => {
    const json = serializeInput({ payment: { type: "card", card: { number: "0000 0000 0000 0000", expMonth: 12, expYear: 2030, cvc: "123" } } })!
    expect(json).toContain("•••• 0000")
    expect(json).not.toContain("0000 0000")
    expect(json).not.toContain("123")
    expect(json).toContain("expMonth")
  })

  it("masks secrets and card numbers hiding in free text", () => {
    expect(maskSecretsInText("key pk_live_AbCdEf123456 and whsec_QUJDREVGRw== ok")).toBe("key pk_live_… and whsec_… ok")
    expect(maskSecretsInText("Authorization: Bearer abcdefghijklmnop1234")).toContain("Bearer …")
    expect(maskSecretsInText("card 0000000000000000 order NM-12345 phone 4155550123")).toBe("card •••• 0000 order NM-12345 phone 4155550123")
  })

  it("truncates to 2 KB and keeps JSON valid", () => {
    const big = serializeInput({ items: Array.from({ length: 500 }, (_, i) => ({ i, text: "x".repeat(100) })) })!
    expect(big.length).toBeLessThanOrEqual(2048)
    expect(() => JSON.parse(big)).not.toThrow()
    expect(serializeInput({})).toBeNull()
  })
})

describe("REST routes", () => {
  it("maps routes to the operations the MCP tools share", () => {
    expect(matchApiRoute("GET", "/api/v1/products")).toMatchObject({ op: "search_products", action: "GET /api/v1/products" })
    expect(matchApiRoute("GET", "/api/v1/products/nimbu-mirchi-door-charm")).toMatchObject({ op: "get_product", params: { slug: "nimbu-mirchi-door-charm" }, action: "GET /api/v1/products/{slug}" })
    expect(matchApiRoute("PATCH", "/api/v1/cart/items/SKU-1")).toMatchObject({ op: "update_cart_item", params: { sku: "SKU-1" } })
    expect(matchApiRoute("POST", "/api/v1/orders/PB-1/cancel")).toMatchObject({ op: "cancel_order", params: { order_number: "PB-1" } })
  })
  it("never logs the feed itself or the account-security routes generically", () => {
    for (const p of ["/api/v1/activity", "/api/v1/activity/", "/api/v1/auth/signin", "/api/v1/api-keys", "/api/v1/api-keys/abc", "/api/v1/agents/1", "/api/v1/me/2fa/setup"])
      expect(matchApiRoute("GET", p).skip).toBe(true)
    expect(matchApiRoute("GET", "/api/v1/me").skip).toBe(false)
  })
})

describe("summaries", () => {
  it("reads like a person wrote it", () => {
    expect(summarize("search_products", { input: { query: "linen" }, data: { total: 6 } })).toBe("Searched for “linen” · 6 results")
    expect(summarize("checkout", { data: { number: "NM-12345", total: 4920, paidWith: "wallet" } })).toBe("Checked out NM-12345 · ₹49.20 from wallet")
    expect(summarize("add_to_cart", { input: { sku: "S1", quantity: 2 }, data: { subtotal: 4800, lines: [{ sku: "S1", name: "Kulhad Chai Set", options: { Size: "Large" } }] } })).toBe("Added 2 × Kulhad Chai Set (Large) to the bag · bag total ₹48")
  })
  it("explains failures", () => {
    const limit = { code: "limit_exceeded", message: "This order (₹12,000) is over the ₹10,000 per-order limit set for Claude." }
    expect(summarize("checkout", { error: limit })).toBe("Tried to check out · over the ₹10,000 per-order limit")
    expect(failureReason({ code: "limit_exceeded", message: "This order (₹9,000) would take Claude over its ₹30,000 monthly limit (₹25,000 already spent this month)." })).toBe("over the ₹30,000 monthly limit")
    expect(failureReason({ code: "insufficient_funds", message: "..." })).toBe("the wallet balance is too low")
  })
})
