import { waitUntil } from "cloudflare:workers"
import { and, eq, gt, ne } from "drizzle-orm"
import QRCode from "qrcode"
import { db } from "@/db"
import { sessions, users, wallets } from "@/db/schema"
import { logActivity } from "./activity"
import { mergeGuestCart } from "./cart"
import {
  generateTotpSecret,
  hashPassword,
  randomToken,
  sha256Hex,
  verifyPassword,
  verifyTotp,
} from "./crypto"
import { newId, ShopError } from "./errors"
import type { SessionUser } from "./types"

export const SESSION_DAYS = 30
const DAY = 86_400_000
const PENDING_MS = 10 * 60_000
const MAX_FAILED = 5
const LOCK_MS = 5 * 60_000

type UserRow = typeof users.$inferSelect

/** Sign-in trail. Attempts are attributed to the account whose email was tried; unknown emails are not recorded. */
const SOMEONE = { type: "person", id: null, name: "Someone" } as const
const authLog = (userId: string, action: string, summary: string, o: { stranger?: boolean; error?: string; input?: unknown } = {}) =>
  logActivity({
    userId,
    channel: "auth",
    actor: o.stranger ? SOMEONE : undefined,
    action,
    summary,
    input: o.input,
    outcome: o.error ? "error" : "ok",
    errorCode: o.error ? action.split(".").pop() : null,
    errorMessage: o.error ?? null,
  })

export function toSessionUser(u: UserRow): SessionUser {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    firstName: u.name.trim().split(/\s+/)[0] ?? u.name,
    totpEnabled: u.totpEnabled,
    createdAt: new Date(u.createdAt).toISOString(),
  }
}

export const normalizeEmail = (e: string) => e.trim().toLowerCase()

async function createSession(
  userId: string,
  meta: { userAgent?: string | null; ip?: string | null },
  pending = false
) {
  const token = randomToken()
  const now = Date.now()
  await db.insert(sessions).values({
    id: await sha256Hex(token),
    userId,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: now + (pending ? PENDING_MS : SESSION_DAYS * DAY),
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
    ip: meta.ip ?? null,
    twoFactorPending: pending,
  })
  return token
}

/* ------------------------------------------------------------------ */
/* Sign up / sign in / sign out                                        */
/* ------------------------------------------------------------------ */

export interface SessionMeta {
  userAgent?: string | null
  ip?: string | null
  /** Guest cart id (`pb_cart` cookie) to merge into the account's cart on sign-in. */
  guestCartId?: string | null
}

export async function signUp(
  input: { name: string; email: string; password: string },
  meta: SessionMeta = {}
) {
  const name = input.name.trim()
  const email = normalizeEmail(input.email)
  if (name.length < 1) throw new ShopError("invalid_request", "Please enter your name.")
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new ShopError("invalid_request", "Please enter a valid email address.")
  if (input.password.length < 8)
    throw new ShopError("invalid_request", "Your password must be at least 8 characters.")
  const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).get()
  if (existing)
    throw new ShopError("conflict", "An account with this email already exists. Try signing in.")
  const id = newId()
  const passwordHash = await hashPassword(input.password)
  await db.batch([
    db.insert(users).values({ id, email, name, passwordHash }),
    db.insert(wallets).values({ userId: id, balance: 0 }),
  ])
  const token = await createSession(id, meta)
  if (meta.guestCartId) await mergeGuestCart(id, meta.guestCartId)
  const row = (await db.select().from(users).where(eq(users.id, id)).get())!
  authLog(id, "signup", "Created the account and signed in", { input: { email } })
  return { user: toSessionUser(row), token }
}

function assertNotLocked(u: UserRow) {
  if (u.lockedUntil && u.lockedUntil > Date.now()) {
    const mins = Math.max(1, Math.ceil((u.lockedUntil - Date.now()) / 60_000))
    throw new ShopError(
      "locked",
      `Too many incorrect attempts. This account is locked for ${mins} more minute${mins === 1 ? "" : "s"}. Try again later.`
    )
  }
}

async function recordFailure(u: UserRow) {
  const failed = u.failedLogins + 1
  if (failed >= MAX_FAILED) {
    await db
      .update(users)
      .set({ failedLogins: 0, lockedUntil: Date.now() + LOCK_MS })
      .where(eq(users.id, u.id))
    throw new ShopError(
      "locked",
      "Too many incorrect attempts. This account is locked for 5 minutes. Try again later."
    )
  }
  await db.update(users).set({ failedLogins: failed }).where(eq(users.id, u.id))
}

const resetFailures = (id: string) =>
  db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, id))

/** Check email + password with lockout handling. Returns the user row. */
async function checkCredentials(email: string, password: string) {
  const u = await db
    .select()
    .from(users)
    .where(eq(users.email, normalizeEmail(email)))
    .get()
  if (!u) {
    // Burn comparable time so unknown emails are not distinguishable by latency.
    await verifyPassword(password, "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAA")
    throw new ShopError("unauthorized", "Incorrect email or password.")
  }
  try {
    assertNotLocked(u)
  } catch (e) {
    authLog(u.id, "signin.blocked", "Sign-in refused · the account is locked after too many wrong passwords", { stranger: true, error: (e as Error).message, input: { email: u.email } })
    throw e
  }
  if (!(await verifyPassword(password, u.passwordHash))) {
    try {
      await recordFailure(u)
    } catch (e) {
      authLog(u.id, "signin.locked", `Wrong password · locked the account for 5 minutes after ${MAX_FAILED} attempts`, { stranger: true, error: (e as Error).message, input: { email: u.email } })
      throw e
    }
    authLog(u.id, "signin.failed", `Wrong password · attempt ${u.failedLogins + 1} of ${MAX_FAILED}`, { stranger: true, error: "Incorrect email or password.", input: { email: u.email } })
    throw new ShopError("unauthorized", "Incorrect email or password.")
  }
  return u
}

export type SignInResult =
  | { status: "ok"; user: SessionUser; token: string }
  | { status: "two_factor_required"; token: string }

export async function signIn(
  input: { email: string; password: string },
  meta: SessionMeta = {}
): Promise<SignInResult> {
  const u = await checkCredentials(input.email, input.password)
  if (u.totpEnabled) {
    const token = await createSession(u.id, meta, true)
    authLog(u.id, "signin.2fa_required", "Password accepted · waiting for the authenticator code", { input: { email: u.email } })
    return { status: "two_factor_required", token }
  }
  await resetFailures(u.id)
  const token = await createSession(u.id, meta)
  if (meta.guestCartId) await mergeGuestCart(u.id, meta.guestCartId)
  authLog(u.id, "signin", "Signed in", { input: { email: u.email } })
  return { status: "ok", user: toSessionUser(u), token }
}

/** Finish a sign-in that returned `two_factor_required`. `token` is the pending session token. */
export async function completeTwoFactor(
  token: string,
  code: string,
  meta: SessionMeta = {}
): Promise<{ user: SessionUser; token: string }> {
  const sid = await sha256Hex(token)
  const s = await db.select().from(sessions).where(eq(sessions.id, sid)).get()
  if (!s || !s.twoFactorPending || s.expiresAt < Date.now())
    throw new ShopError("unauthorized", "Your sign-in has expired. Please sign in again.")
  const u = await db.select().from(users).where(eq(users.id, s.userId)).get()
  if (!u || !u.totpSecret) throw new ShopError("unauthorized", "Please sign in again.")
  assertNotLocked(u)
  if (!(await verifyTotp(u.totpSecret, code))) {
    try {
      await recordFailure(u)
    } catch (e) {
      authLog(u.id, "signin.locked", `Wrong authenticator code · locked the account for 5 minutes`, { stranger: true, error: (e as Error).message })
      throw e
    }
    authLog(u.id, "signin.2fa_failed", `Wrong authenticator code · attempt ${u.failedLogins + 1} of ${MAX_FAILED}`, { stranger: true, error: "That code isn't right." })
    throw new ShopError("unauthorized", "That code isn't right. Check your authenticator app and try again.")
  }
  await resetFailures(u.id)
  authLog(u.id, "signin.2fa", "Signed in with an authenticator code")
  const now = Date.now()
  await db
    .update(sessions)
    .set({ twoFactorPending: false, expiresAt: now + SESSION_DAYS * DAY, lastSeenAt: now })
    .where(eq(sessions.id, sid))
  if (meta.guestCartId) await mergeGuestCart(u.id, meta.guestCartId)
  return { user: toSessionUser(u), token }
}

/**
 * For the OAuth consent screen: verify credentials (and the TOTP code when the account has 2FA)
 * without creating a browser session. Throws ShopError (`two_factor_required` when a code is needed).
 */
export async function authenticateUser(
  email: string,
  password: string,
  totp?: string
): Promise<SessionUser> {
  const u = await checkCredentials(email, password)
  if (u.totpEnabled) {
    if (!totp)
      throw new ShopError("two_factor_required", "Enter the 6-digit code from your authenticator app.")
    if (!u.totpSecret || !(await verifyTotp(u.totpSecret, totp))) {
      await recordFailure(u)
      throw new ShopError("unauthorized", "That code isn't right. Check your authenticator app and try again.")
    }
  }
  await resetFailures(u.id)
  return toSessionUser(u)
}

export async function signOut(token: string) {
  const sid = await sha256Hex(token)
  const s = await db.select({ userId: sessions.userId, pending: sessions.twoFactorPending }).from(sessions).where(eq(sessions.id, sid)).get()
  await db.delete(sessions).where(eq(sessions.id, sid))
  if (s && !s.pending) authLog(s.userId, "signout", "Signed out")
}

/** Resolve a session cookie token to a fully signed-in user (null if missing/expired/2FA pending). */
export async function getSessionUserByToken(token: string | undefined | null) {
  if (!token) return null
  const sid = await sha256Hex(token)
  const now = Date.now()
  const row = await db
    .select({ user: users, lastSeenAt: sessions.lastSeenAt, twoFactorPending: sessions.twoFactorPending })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sid), gt(sessions.expiresAt, now)))
    .get()
  if (!row || row.twoFactorPending) return null
  if (now - row.lastSeenAt > 5 * 60_000)
    waitUntil(db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, sid)).then(() => undefined))
  return toSessionUser(row.user)
}

/* ------------------------------------------------------------------ */
/* Account security                                                    */
/* ------------------------------------------------------------------ */

async function getUserRow(userId: string) {
  const u = await db.select().from(users).where(eq(users.id, userId)).get()
  if (!u) throw new ShopError("unauthorized", "Please sign in.")
  return u
}

async function requirePassword(u: UserRow, password: string) {
  if (!(await verifyPassword(password, u.passwordHash)))
    throw new ShopError("unauthorized", "Your current password is incorrect.")
}

export async function changePassword(
  userId: string,
  input: { currentPassword: string; newPassword: string },
  keepToken?: string | null
) {
  const u = await getUserRow(userId)
  await requirePassword(u, input.currentPassword)
  if (input.newPassword.length < 8)
    throw new ShopError("invalid_request", "Your new password must be at least 8 characters.")
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(input.newPassword) })
    .where(eq(users.id, userId))
  // Sign out everywhere else.
  const keep = keepToken ? await sha256Hex(keepToken) : ""
  await db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.id, keep)))
  authLog(userId, "password.changed", "Changed the password and signed out other devices")
  return { ok: true as const }
}

export async function updateProfile(
  userId: string,
  input: { name?: string; email?: string; currentPassword?: string }
) {
  const u = await getUserRow(userId)
  const patch: Partial<UserRow> = {}
  if (input.name !== undefined) {
    const name = input.name.trim()
    if (!name) throw new ShopError("invalid_request", "Please enter your name.")
    patch.name = name
  }
  if (input.email !== undefined && normalizeEmail(input.email) !== u.email) {
    const email = normalizeEmail(input.email)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new ShopError("invalid_request", "Please enter a valid email address.")
    if (!input.currentPassword)
      throw new ShopError("invalid_request", "Enter your current password to change your email.")
    await requirePassword(u, input.currentPassword)
    const taken = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).get()
    if (taken) throw new ShopError("conflict", "That email is already used by another account.")
    patch.email = email
  }
  if (Object.keys(patch).length) await db.update(users).set(patch).where(eq(users.id, userId))
  return toSessionUser(await getUserRow(userId))
}

export async function listSessions(userId: string, currentToken?: string | null) {
  const current = currentToken ? await sha256Hex(currentToken) : null
  const rows = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, Date.now())))
    .all()
  return rows
    .filter((s) => !s.twoFactorPending)
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .map((s) => ({
      id: s.id,
      current: s.id === current,
      userAgent: s.userAgent,
      ip: s.ip,
      createdAt: new Date(s.createdAt).toISOString(),
      lastSeenAt: new Date(s.lastSeenAt).toISOString(),
    }))
}

export async function revokeSession(userId: string, sessionId: string) {
  const res = await db
    .delete(sessions)
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
    .returning({ id: sessions.id })
  if (!res.length) throw new ShopError("not_found", "That session no longer exists.")
  return { ok: true as const }
}

/* ------------------------------ 2FA ------------------------------- */

export async function beginTotpSetup(userId: string) {
  const u = await getUserRow(userId)
  if (u.totpEnabled)
    throw new ShopError("conflict", "Two-factor authentication is already turned on.")
  const secret = generateTotpSecret()
  await db.update(users).set({ totpSecret: secret }).where(eq(users.id, userId))
  const otpauthUrl = `otpauth://totp/${encodeURIComponent("Nimbu Mirchi")}:${encodeURIComponent(u.email)}?secret=${secret}&issuer=${encodeURIComponent("Nimbu Mirchi")}&algorithm=SHA1&digits=6&period=30`
  const svg = await QRCode.toString(otpauthUrl, { type: "svg", margin: 1 })
  const qrDataUrl = `data:image/svg+xml;base64,${btoa(svg)}`
  return { secret, otpauthUrl, qrDataUrl }
}

export async function confirmTotp(userId: string, code: string) {
  const u = await getUserRow(userId)
  if (u.totpEnabled)
    throw new ShopError("conflict", "Two-factor authentication is already turned on.")
  if (!u.totpSecret) throw new ShopError("invalid_request", "Start two-factor setup first.")
  if (!(await verifyTotp(u.totpSecret, code)))
    throw new ShopError("invalid_request", "That code isn't right. Check your authenticator app and try again.")
  await db.update(users).set({ totpEnabled: true }).where(eq(users.id, userId))
  authLog(userId, "2fa.enabled", "Turned on two-factor authentication")
  return { ok: true as const }
}

export async function disableTotp(userId: string, password: string) {
  const u = await getUserRow(userId)
  await requirePassword(u, password)
  await db.update(users).set({ totpEnabled: false, totpSecret: null }).where(eq(users.id, userId))
  authLog(userId, "2fa.disabled", "Turned off two-factor authentication")
  return { ok: true as const }
}
