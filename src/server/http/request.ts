import { noteAuthed } from "../shop/activity"
import { authenticateApiKey } from "../shop/agents"
import { getSessionUserByToken } from "../shop/auth"
import type { CartOwner } from "../shop/cart"
import { ShopError } from "../shop/errors"
import type { Actor, SessionUser, Via } from "../shop/types"
import { COOKIES, parseCookies } from "./cookies"

/** Helpers that turn a Web `Request` into an authenticated user/actor. Server-only. */

export function getSessionToken(request: Request) {
  return parseCookies(request.headers.get("cookie"))[COOKIES.session] ?? null
}

export function getGuestCartId(request: Request) {
  return parseCookies(request.headers.get("cookie"))[COOKIES.cart] ?? null
}

export function getClientMeta(request: Request) {
  return {
    userAgent: request.headers.get("user-agent"),
    ip:
      request.headers.get("cf-connecting-ip") ??
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      null,
    guestCartId: getGuestCartId(request),
  }
}

/** The signed-in user from the `pb_session` cookie, or null. (For the OAuth consent screen etc.) */
const sessionUsers = new WeakMap<Request, Promise<SessionUser | null>>()

export async function getSessionUser(request: Request): Promise<SessionUser | null> {
  let pending = sessionUsers.get(request)
  if (!pending) {
    pending = getSessionUserByToken(getSessionToken(request))
    sessionUsers.set(request, pending)
  }
  const user = await pending
  if (user) noteAuthed({ user, actor: { userId: user.id, via: "web" }, method: "session" }, false)
  return user
}

export interface Authed {
  user: SessionUser
  actor: Actor
  /** How the request authenticated. */
  method: "api_key" | "session"
}

/**
 * Authenticate a request by `Authorization: Bearer pk_live_...` or the session cookie.
 * Returns null when there are no credentials. Throws 401 when an API key is presented but invalid.
 */
export async function getActorFromRequest(request: Request, via: Via = "api"): Promise<Authed | null> {
  const auth = request.headers.get("authorization")
  if (auth) {
    const m = /^Bearer\s+(\S+)$/i.exec(auth)
    if (!m) throw new ShopError("unauthorized", "Send your API key as `Authorization: Bearer pk_live_...`.")
    const hit = await authenticateApiKey(m[1]!)
    if (!hit) throw new ShopError("unauthorized", "That API key isn't valid or has been revoked.")
    const authed: Authed = { user: hit.user, actor: hit.actor, method: "api_key" }
    noteAuthed(authed)
    return authed
  }
  const user = await getSessionUser(request)
  if (!user) return null
  // In-page agents (WebMCP) act through the signed-in session and label themselves.
  // Only honoured for session auth, never for API keys.
  const declared = request.headers.get("x-nimbu-via")
  const sessionVia: Via = declared === "webmcp" ? "webmcp" : via
  const authed: Authed = { user, actor: { userId: user.id, via: sessionVia }, method: "session" }
  noteAuthed(authed)
  return authed
}

/** Like getActorFromRequest but throws 401 when nobody is signed in. */
export async function requireUser(request: Request, via: Via = "api"): Promise<Authed> {
  const a = await getActorFromRequest(request, via)
  if (!a) throw new ShopError("unauthorized", "Please sign in, or send an API key as `Authorization: Bearer pk_live_...`.")
  return a
}

/** Account management (keys, agents, 2FA, password) needs a real browser session, not an API key. */
export async function requireSessionUser(request: Request, via: Via = "api") {
  const a = await getActorFromRequest(request, via)
  if (!a) throw new ShopError("unauthorized", "Please sign in to continue.")
  if (a.method !== "session")
    throw new ShopError("forbidden", "This action needs you to be signed in on the website, not with an API key.")
  return a
}

/** Whose cart a request refers to: the signed-in user's, else the guest cart cookie. */
export async function getCartOwner(request: Request, authed?: Authed | null): Promise<CartOwner> {
  const a = authed === undefined ? await getActorFromRequest(request) : authed
  return { userId: a?.user.id ?? null, guestCartId: getGuestCartId(request) }
}
