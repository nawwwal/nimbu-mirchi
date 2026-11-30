/**
 * The OAuth consent screen at /oauth/authorize. Server-rendered HTML styled with the shop's own stylesheet.
 * Signed-out visitors are sent to /signin?redirect=<this URL>. SERVER-ONLY.
 */
import { AuthorizationError, CimdFetchError, type OAuthHelpers } from "@cloudflare/workers-oauth-provider"
import appCss from "@/styles.css?url"
import { getSessionUser } from "@/server/http/request"
import { formatMoney, getWallet, setAgentLimits, upsertAgentClient } from "@/server/shop"
import { logActivity } from "@/server/shop/activity"

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export const SCOPE = "shop"

const ACCESS = [
  ["Browse the catalogue", "Search products, read details, prices and availability."],
  ["Manage your bag", "Add, change and remove items in your shopping bag."],
  ["Place orders paid from your Mirchi wallet", "Check out using your wallet balance only, within the limits you set below. It can never use your cards."],
  ["See your order history", "View, cancel and ask for refunds on your orders, and see your wallet activity."],
] as const

function page(title: string, body: string, status = 200, extraHeaders?: Headers) {
  const headers = extraHeaders ?? new Headers()
  headers.set("content-type", "text/html; charset=utf-8")
  headers.set("cache-control", "no-store")
  headers.set("x-frame-options", "DENY")
  headers.set("content-security-policy", "frame-ancestors 'none'")
  // `same-origin`, not `no-referrer`: with no-referrer, browsers send `Origin: null` on the consent form POST.
  headers.set("referrer-policy", "same-origin")
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><meta name="theme-color" content="#f7f4ef"><title>${esc(title)} · Nimbu Mirchi</title><link rel="stylesheet" href="${esc(appCss)}"><link rel="icon" href="/favicon.ico"></head><body>
<header class="border-b border-line"><div class="mx-auto flex h-16 max-w-[1280px] items-center px-5 sm:px-8"><a href="/" class="font-display text-2xl tracking-tight whitespace-nowrap">Pebble <span class="text-clay">&amp;</span> Co.</a></div></header>
<main class="mx-auto w-full max-w-xl px-5 py-12 sm:py-16">${body}</main></body></html>`,
    { status, headers }
  )
}

function errorPage(message: string, status = 400) {
  return page(
    "Something went wrong",
    `<p class="text-xs font-medium uppercase tracking-[0.16em] text-clay-dark">Connection request</p>
<h1 class="font-display mt-3 text-3xl leading-tight sm:text-4xl">We couldn't complete that request</h1>
<p class="mt-4 text-ink-2">${esc(message)}</p>
<p class="mt-8"><a href="/" class="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[0.9375rem] font-medium text-paper">Back to the shop</a></p>`,
    status
  )
}

const inputClass =
  "h-11 w-full rounded-xl bg-card pl-8 pr-3.5 text-[0.9375rem] text-ink tabular-nums shadow-[inset_0_0_0_1px_var(--color-line)] placeholder:text-ink-3 transition-[box-shadow] duration-150 hover:shadow-[inset_0_0_0_1px_var(--color-ink-3)] focus-visible:outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--color-clay)]"

/** Dollars from a form field -> cents, or null for blank (no limit). Throws on junk. */
function dollarsToCents(raw: FormDataEntryValue | null): number | null {
  const s = String(raw ?? "").trim().replace(/^\$/, "").replace(/,/g, "")
  if (!s) return null
  const n = Number(s)
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw new Error("Spending limits must be an amount in dollars, like 100.")
  return Math.round(n * 100)
}

const limitsSentence = (perOrder: number | null, monthly: number | null) =>
  perOrder == null && monthly == null
    ? "no spending limits"
    : [perOrder == null ? null : `${formatMoney(perOrder)} per order`, monthly == null ? null : `${formatMoney(monthly)} per month`].filter(Boolean).join(", ")

export async function handleAuthorize(request: Request, oauth: OAuthHelpers): Promise<Response> {
  const url = new URL(request.url)
  try {
    const user = await getSessionUser(request)
    if (!user) {
      // POSTs can't be resumed; a signed-out POST just restarts from the top.
      const back = `${url.pathname}${url.search}`
      return Response.redirect(`${url.origin}/signin?redirect=${encodeURIComponent(back)}`, 302)
    }

    if (request.method === "POST") return await decide(request, oauth, user.id, user.name)
    if (request.method !== "GET" && request.method !== "HEAD") return errorPage("That request method isn't supported.", 405)

    const authRequest = await oauth.parseAuthRequest(request)
    const details = await oauth.describeConsent(authRequest)
    const consent = await oauth.beginConsent(authRequest)
    const wallet = await getWallet(user.id, 1)

    const clientName = details.clientName || "An application"
    // Registration itself is anonymous; the first time the client can be tied to an account is when it asks for consent.
    logActivity({
      userId: user.id,
      channel: "oauth",
      actor: { type: "agent", id: details.clientId, name: clientName.slice(0, 80) },
      action: "oauth.consent.shown",
      summary: `${clientName} asked to connect to the account`,
      input: { client: clientName, publishedBy: details.clientDomain ?? null, redirectHost: details.redirectHost, scope: details.scope },
    })
    const origin = details.clientDomain
      ? `Published by <strong class="font-medium text-ink">${esc(details.clientDomain)}</strong>.`
      : "This app registered itself, so its name has not been verified."
    const warn = details.redirectIsLoopback
      ? `<p class="mt-4 rounded-2xl bg-clay-soft px-4 py-3 text-sm text-clay-dark">This connects an app running on your own computer. Continue only if you just started connecting from it.</p>`
      : ""

    const body = `
<p class="text-xs font-medium uppercase tracking-[0.16em] text-clay-dark">Connect an agent</p>
<h1 class="font-display mt-3 text-3xl leading-tight sm:text-4xl">Let ${esc(clientName)} shop for you?</h1>
<p class="mt-4 text-ink-2">Signed in as <strong class="font-medium text-ink">${esc(user.name)}</strong> (${esc(user.email)}). ${origin} After you allow it, you'll be sent back to <strong class="font-medium text-ink">${esc(details.redirectHost)}</strong>.</p>
${warn}
<form method="post" class="mt-8 space-y-8">
  <input type="hidden" name="handle" value="${esc(consent.handle)}">
  <section>
    <h2 class="font-display text-xl">${esc(clientName)} will be able to</h2>
    <ul class="mt-3 divide-y divide-line rounded-2xl bg-card shadow-[inset_0_0_0_1px_var(--color-line)]">
      ${ACCESS.map(
        ([t, d]) => `<li class="px-5 py-3.5"><span class="block font-medium">${esc(t)}</span><span class="block text-sm text-ink-2">${esc(d)}</span></li>`
      ).join("")}
    </ul>
  </section>
  <section>
    <div class="flex items-baseline justify-between gap-4">
      <h2 class="font-display text-xl">Spending limits</h2>
      <p class="text-sm text-ink-2">Wallet balance <strong class="font-medium text-ink tabular-nums">${esc(formatMoney(wallet.balance))}</strong></p>
    </div>
    <p class="mt-1 text-sm text-ink-2">Orders over a limit are declined. Leave a field empty for no limit. You can change these any time under Account.</p>
    <div class="mt-4 grid gap-4 sm:grid-cols-2">
      <label class="block"><span class="mb-1.5 block text-sm font-medium">Per order</span><span class="relative block"><span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3">$</span><input class="${inputClass}" name="per_order" inputmode="decimal" autocomplete="off" value="100" placeholder="No limit"></span></label>
      <label class="block"><span class="mb-1.5 block text-sm font-medium">Per month</span><span class="relative block"><span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3">$</span><input class="${inputClass}" name="monthly" inputmode="decimal" autocomplete="off" value="300" placeholder="No limit"></span></label>
    </div>
  </section>
  <div class="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
    <button name="decision" value="deny" class="inline-flex h-12 items-center justify-center rounded-full bg-card px-6 font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-line)] transition-[transform,background-color] duration-150 hover:bg-paper-2 active:scale-[0.96]">Deny</button>
    <button name="decision" value="approve" class="inline-flex h-12 items-center justify-center rounded-full bg-ink px-7 font-medium text-paper transition-[transform,background-color] duration-150 hover:bg-[#3a342c] active:scale-[0.96]">Allow</button>
  </div>
</form>`
    return page(`Connect ${clientName}`, body, 200, consent.headers)
  } catch (err) {
    if (err instanceof AuthorizationError && err.redirectTo) return Response.redirect(err.redirectTo, 302)
    if (err instanceof AuthorizationError) return errorPage(err.description || "This connection request isn't valid. Start again from your app.")
    if (err instanceof CimdFetchError) return errorPage("We couldn't verify that app. Try again from the app.")
    throw err
  }
}

async function decide(request: Request, oauth: OAuthHelpers, userId: string, userName: string): Promise<Response> {
  // Same-origin only (the consent handle is also bound to this browser by a cookie).
  // Prefer Sec-Fetch-Site (set by every current browser); fall back to Origin for older clients.
  const site = request.headers.get("sec-fetch-site")
  const origin = request.headers.get("origin")
  const crossSite = site
    ? site !== "same-origin"
    : !!origin && origin !== "null" && origin !== new URL(request.url).origin
  if (crossSite) return errorPage("That request didn't come from the shop.", 403)

  const form = await request.formData()
  const handle = String(form.get("handle") ?? "")

  if (form.get("decision") !== "approve") {
    const denied = await oauth.denyConsent(request, handle)
    const who = (await oauth.lookupClient(denied.request.clientId))?.clientName || "the app"
    logActivity({
      userId,
      channel: "oauth",
      action: "oauth.consent.denied",
      summary: `Declined ${who}'s request to connect`,
      input: { clientId: denied.request.clientId },
    })
    return new Response(null, { status: 302, headers: denied.headers })
  }

  let perOrder: number | null
  let monthly: number | null
  try {
    perOrder = dollarsToCents(form.get("per_order"))
    monthly = dollarsToCents(form.get("monthly"))
  } catch (e) {
    return errorPage((e as Error).message + " Go back and try again.")
  }

  const approved = await oauth.approveConsent(request, handle, { scope: [SCOPE] })
  const clientId = approved.request.clientId
  const client = await oauth.lookupClient(clientId)
  const clientName = (client?.clientName || "Connected agent").slice(0, 80)

  const row = await upsertAgentClient(userId, clientId, clientName)
  await setAgentLimits(userId, row.id, { perOrderLimit: perOrder, monthlyLimit: monthly, enabled: true, quiet: true })
  logActivity({
    userId,
    channel: "oauth",
    action: "oauth.consent.approved",
    summary: `Allowed ${clientName} to connect · ${limitsSentence(perOrder, monthly)}`,
    input: { clientId, perOrderLimitCents: perOrder, monthlyLimitCents: monthly },
  })

  const { redirectTo } = await oauth.completeAuthorization({
    request: approved.request,
    userId,
    metadata: { clientName, userName },
    scope: [SCOPE],
    props: { userId, clientId, clientName },
  })
  approved.headers.set("location", redirectTo)
  return new Response(null, { status: 302, headers: approved.headers })
}
