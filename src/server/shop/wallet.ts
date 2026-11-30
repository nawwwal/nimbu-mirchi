import { desc, eq, inArray, sql } from "drizzle-orm"
import { db } from "@/db"
import { orders, walletTransactions, wallets } from "@/db/schema"
import { newId, ShopError } from "./errors"
import { refundRazorpayPayment, verifyRazorpayPayment, type RazorpayProof } from "./razorpay"
import { isAgent, type Actor } from "./types"

export const TOPUP_MIN = 10_000
export const TOPUP_MAX = 5_000_000

export interface WalletTransactionView {
  id: string
  type: "topup" | "purchase" | "refund"
  /** Signed paise. */
  amount: number
  balanceAfter: number
  description: string
  clientName: string | null
  orderNumber: string | null
  createdAt: string
}

export async function ensureWallet(userId: string) {
  await db.insert(wallets).values({ userId, balance: 0 }).onConflictDoNothing()
  return (await db.select().from(wallets).where(eq(wallets.userId, userId)).get())!
}

export async function getWallet(userId: string, limit = 50) {
  const w = await ensureWallet(userId)
  const rows = await db
    .select()
    .from(walletTransactions)
    .where(eq(walletTransactions.userId, userId))
    .orderBy(desc(walletTransactions.createdAt))
    .limit(Math.min(limit, 200))
    .all()
  const orderIds = [...new Set(rows.map((r) => r.orderId).filter((x): x is string => !!x))]
  const numbers = new Map(
    orderIds.length
      ? (
          await db
            .select({ id: orders.id, number: orders.number })
            .from(orders)
            .where(inArray(orders.id, orderIds))
            .all()
        ).map((o) => [o.id, o.number])
      : []
  )
  return {
    balance: w.balance,
    topupMin: TOPUP_MIN,
    topupMax: TOPUP_MAX,
    transactions: rows.map(
      (t): WalletTransactionView => ({
        id: t.id,
        type: t.type as WalletTransactionView["type"],
        amount: t.amount,
        balanceAfter: t.balanceAfter,
        description: t.description,
        clientName: t.clientName,
        orderNumber: t.orderId ? (numbers.get(t.orderId) ?? null) : null,
        createdAt: new Date(t.createdAt).toISOString(),
      })
    ),
  }
}

/** Add funds through Razorpay. Amount in paise, ₹100 to ₹50,000. People only: agents cannot fund the wallet. */
export async function topUpWallet(actor: Actor, amount: number, proof: RazorpayProof) {
  if (isAgent(actor))
    throw new ShopError("forbidden", "Agents can't add funds. The account owner tops up the wallet.")
  if (!Number.isInteger(amount) || amount < TOPUP_MIN || amount > TOPUP_MAX)
    throw new ShopError("invalid_request", "You can add between ₹100 and ₹50,000 at a time.")
  const paid = await verifyRazorpayPayment(proof, amount, { userId: actor.userId, purpose: "topup" })
  try {
    await credit(actor.userId, amount, `Added funds with ${paid.brand} · ${paid.reference}`)
  } catch (e) {
    await refundRazorpayPayment(paid.paymentId, amount)
    throw e
  }
  return getWallet(actor.userId)
}

async function credit(userId: string, amount: number, description: string) {
  await ensureWallet(userId)
  const [row] = await db
    .update(wallets)
    .set({ balance: sql`${wallets.balance} + ${amount}`, updatedAt: Date.now() })
    .where(eq(wallets.userId, userId))
    .returning({ balance: wallets.balance })
  await db.insert(walletTransactions).values({
    id: newId(),
    userId,
    type: "topup",
    amount,
    balanceAfter: row!.balance,
    description,
  })
}
