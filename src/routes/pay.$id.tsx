import { countryName } from "@/components/commerce/address-form"
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router"
import {
  CheckCircleIcon,
  ClockCountdownIcon,
  CreditCardIcon,
  LockSimpleIcon,
  ProhibitIcon,
  QuestionIcon,
  RobotIcon,
  UserSwitchIcon,
  WalletIcon,
  XCircleIcon,
} from "@phosphor-icons/react"
import { declinePaymentRequest, getPaymentRequest, payPaymentRequest } from "@/server/fns/payment-links"
import { signOut } from "@/server/fns/auth"
import { formatPrice } from "@/data/catalog"
import { Container } from "@/components/ui/container"
import { Button, buttonClass } from "@/components/ui/button"
import { Dialog } from "@/components/ui/dialog"
import { cn } from "@/components/ui/cn"
import { CardForm, MirchiPayHeader } from "@/components/commerce/card-form"
import { SummaryRow } from "@/components/commerce/order-summary"
import { ChoiceCard, FormError, Panel, PanelTitle } from "@/components/commerce/panel"
import { emptyCard, errMsg, formatDateTime, optionsLabel, parseCard, type CardErrors } from "@/components/commerce/format"
import { useViewer } from "@/components/layout/viewer"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/pay/$id")({
  beforeLoad: ({ context, location }) => {
    if (!context.viewer.user) throw redirect({ to: "/signin", search: { redirect: location.href } })
    return { user: context.viewer.user }
  },
  loader: ({ params }) => getPaymentRequest({ data: { id: params.id } }),
  head: () => pageHead({ title: "Payment request", description: "Review an order put together for you and pay for it securely." }),
  component: PayPage,
})

type Data = Awaited<ReturnType<typeof getPaymentRequest>>
type Found = Extract<Data, { state: "found" }>
type Link = Found["link"]

function PayPage() {
  const data = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const { id } = Route.useParams()
  if (data.state === "not_found")
    return (
      <Outcome icon={<QuestionIcon size={40} className="text-ink-3" />} title="We can’t find that payment request">
        <p>Check the link you were sent. Payment requests that are still waiting for you are listed in your account.</p>
        <Link to="/account/orders" className={buttonClass({ size: "lg", className: "mt-8" })}>View your orders</Link>
      </Outcome>
    )
  if (data.state === "other_account") return <OtherAccount email={user.email} id={id} />
  return <Request initial={data} />
}

function Outcome({ icon, title, tone = "neutral", children }: { icon: ReactNode; title: string; tone?: "moss" | "neutral"; children: ReactNode }) {
  return (
    <Container className="py-16 sm:py-24">
      <div className={cn("rise-in mx-auto max-w-xl rounded-3xl px-6 py-10 text-center sm:px-10", tone === "moss" ? "bg-moss-soft" : "bg-paper-2")}>
        <span className="mx-auto grid place-items-center">{icon}</span>
        <h1 className="font-display mt-4 text-4xl leading-tight">{title}</h1>
        <div className="mx-auto mt-3 max-w-md text-ink-2">{children}</div>
      </div>
    </Container>
  )
}

function OtherAccount({ email, id }: { email: string; id: string }) {
  const router = useRouter()
  const { refresh } = useViewer()
  const [pending, setPending] = useState(false)
  async function switchAccount() {
    setPending(true)
    try {
      await signOut()
    } catch {
      /* cleared server side either way */
    }
    await refresh()
    await router.navigate({ to: "/signin", search: { redirect: `/pay/${id}` } })
  }
  return (
    <Outcome icon={<UserSwitchIcon size={40} className="text-ink-2" />} title="This request is for another account">
      <p>
        You&rsquo;re signed in as <strong className="font-medium text-ink">{email}</strong>. Sign in with the account the payment request was sent to.
      </p>
      <Button size="lg" className="mt-8" disabled={pending} onClick={switchAccount}>
        {pending ? "Signing out…" : "Switch account"}
      </Button>
    </Outcome>
  )
}

const who = (l: Link) => l.agent ?? "Your assistant"

function Resolved({ link }: { link: Link }) {
  if (link.status === "paid")
    return (
      <Outcome tone="moss" icon={<CheckCircleIcon size={40} weight="fill" className="text-moss" />} title="This request has been paid">
        <p>
          Order <strong className="font-semibold text-ink">{link.orderNumber}</strong> for {formatPrice(link.total)} is confirmed.
        </p>
        {link.orderNumber ? (
          <Link to="/orders/$number" params={{ number: link.orderNumber }} className={buttonClass({ size: "lg", className: "mt-8" })}>
            View order
          </Link>
        ) : null}
      </Outcome>
    )
  const copy = {
    declined: { icon: <XCircleIcon size={40} className="text-ink-3" />, title: "You declined this request", body: `Nothing was charged. ${who(link)} has been told.` },
    cancelled: { icon: <ProhibitIcon size={40} className="text-ink-3" />, title: "This request was withdrawn", body: `${who(link)} cancelled it before it was paid. Nothing was charged.` },
    expired: { icon: <ClockCountdownIcon size={40} className="text-ink-3" />, title: "This payment link has expired", body: `Payment links stay open for 30 minutes. Ask ${who(link)} to send a new one if you still want these items.` },
  }[link.status as "declined" | "cancelled" | "expired"]
  return (
    <Outcome icon={copy.icon} title={copy.title}>
      <p>{copy.body}</p>
      <Link to="/" className={buttonClass({ variant: "secondary", size: "lg", className: "mt-8" })}>Continue shopping</Link>
    </Outcome>
  )
}

function useCountdown(expiresAt: string) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  if (now === null) return null
  return Math.max(0, new Date(expiresAt).getTime() - now)
}

function countdownLabel(ms: number) {
  const m = Math.floor(ms / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  return m >= 1 ? `${m} min ${String(s).padStart(2, "0")} s` : `${s} s`
}

function Request({ initial }: { initial: Found }) {
  const router = useRouter()
  const { refresh } = useViewer()
  const paymentRef = useRef<HTMLDivElement>(null)
  const [link, setLink] = useState(initial.link)
  const { cards, walletBalance } = initial
  const [tab, setTab] = useState<"card" | "wallet">(cards.length === 0 && walletBalance >= initial.link.total ? "wallet" : "card")
  const [cardChoice, setCardChoice] = useState<string>(cards[0]?.id ?? "new")
  const [card, setCard] = useState(emptyCard)
  const [cardErrors, setCardErrors] = useState<CardErrors>({})
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)
  const [declineOpen, setDeclineOpen] = useState(false)
  const [declining, setDeclining] = useState(false)
  const left = useCountdown(link.expiresAt)

  useEffect(() => setLink(initial.link), [initial.link])

  // The agent can withdraw the request while it's open here; keep the page honest.
  useEffect(() => {
    if (link.status !== "open" || pending) return
    const t = setInterval(() => {
      getPaymentRequest({ data: { id: link.id } }).then((d) => d.state === "found" && d.link.status !== "open" && setLink(d.link), () => {})
    }, 10000)
    return () => clearInterval(t)
  }, [link.id, link.status, pending])

  useEffect(() => {
    if (left === 0 && link.status === "open" && !pending) void router.invalidate()
  }, [left, link.status, pending, router])

  if (link.status !== "open") return <Resolved link={link} />

  const walletOk = walletBalance >= link.total
  const a = link.shippingAddress

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (pending) return
    setError(undefined)
    let payment: { type: "wallet" } | { type: "card"; paymentMethodId: string } | { type: "card"; card: Extract<ReturnType<typeof parseCard>, { ok: true }>["card"] } = { type: "wallet" }
    if (tab === "card") {
      if (cardChoice !== "new") payment = { type: "card", paymentMethodId: cardChoice }
      else {
        const parsed = parseCard(card)
        if (!parsed.ok) {
          setCardErrors(parsed.errors)
          requestAnimationFrame(() => document.querySelector("[aria-invalid=true]")?.scrollIntoView({ block: "center", behavior: "smooth" }))
          return
        }
        setCardErrors({})
        payment = { type: "card", card: parsed.card }
      }
    }
    setPending(true)
    try {
      const res = await payPaymentRequest({ data: { id: link.id, payment } })
      void refresh()
      await router.navigate({ to: "/orders/$number", params: { number: res.order.number }, search: { placed: 1 } })
    } catch (err) {
      setError(errMsg(err, "We couldn't complete your payment. Please try again."))
      setPending(false)
      // The request may have been withdrawn or expired meanwhile.
      getPaymentRequest({ data: { id: link.id } }).then((d) => d.state === "found" && setLink(d.link), () => {})
      requestAnimationFrame(() => paymentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }))
    }
  }

  async function decline() {
    setDeclining(true)
    try {
      setLink(await declinePaymentRequest({ data: { id: link.id } }))
      setDeclineOpen(false)
    } catch (err) {
      setError(errMsg(err))
      setDeclineOpen(false)
    }
    setDeclining(false)
  }

  return (
    <Container className="pt-10 pb-4 sm:pt-14">
      <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-clay-dark">Payment request</p>
      <h1 className="font-display mb-3 text-4xl leading-tight sm:text-5xl">Review and pay</h1>
      <p className="mb-8 max-w-xl text-ink-2 sm:mb-10">
        {who(link)} put this order together and is waiting for you to pay. Check the items and delivery details first.
      </p>

      <form id="pay-form" onSubmit={onSubmit} noValidate className="grid items-start gap-8 lg:grid-cols-[1fr_25rem] lg:gap-12">
        <div className="space-y-6">
          <Panel>
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-paper-2 text-ink-2">
                <RobotIcon size={22} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.9375rem] font-medium">{who(link)}</p>
                <p suppressHydrationWarning className="text-sm text-ink-3">
                  Requested {formatDateTime(link.createdAt)}
                </p>
                {link.note ? (
                  <blockquote className="mt-3 rounded-2xl bg-paper-2 px-4 py-3 text-[0.9375rem] leading-relaxed text-ink-2">{link.note}</blockquote>
                ) : null}
              </div>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium tabular-nums",
                  left !== null && left < 5 * 60_000 ? "bg-clay-soft text-clay-dark" : "bg-paper-2 text-ink-2",
                )}
                suppressHydrationWarning
              >
                <ClockCountdownIcon size={14} />
                {left === null ? "Open" : `Expires in ${countdownLabel(left)}`}
              </span>
            </div>
          </Panel>

          <Panel>
            <PanelTitle step={1} title="Delivery" />
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <p className="mb-1 text-sm text-ink-3">Ship to</p>
                <p className="text-[0.9375rem] font-medium">{a.fullName}</p>
                <p className="text-sm leading-relaxed text-ink-2">
                  {a.line1}
                  {a.line2 ? `, ${a.line2}` : ""}
                  <br />
                  {a.city}, {a.region} {a.postalCode}
                  <br />
                  {countryName(a.country)}
                </p>
              </div>
              <div>
                <p className="mb-1 text-sm text-ink-3">Method</p>
                <p className="text-[0.9375rem] font-medium">{link.shippingMethod.label}</p>
                <p className="text-sm text-ink-2">{link.shippingMethod.id === "express" ? "Arrives in 1 to 2 working days" : "Arrives in 4 to 6 working days"}</p>
              </div>
            </div>
          </Panel>

          <div ref={paymentRef} className="scroll-mt-28">
            <Panel>
              <PanelTitle step={2} title="Payment" />
              <div role="tablist" aria-label="Payment method" className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-paper-2 p-1">
                {(
                  [
                    ["card", "Card", CreditCardIcon],
                    ["wallet", "Wallet", WalletIcon],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={tab === id}
                    onClick={() => setTab(id)}
                    disabled={id === "wallet" && !walletOk}
                    className={cn(
                      "flex h-11 items-center justify-center gap-2 rounded-full text-[0.9375rem] font-medium transition-[background-color,box-shadow,color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.98]",
                      tab === id ? "bg-card text-ink shadow-[0_1px_2px_rgb(35_31_26/0.08),0_0_0_1px_var(--color-line)]" : "text-ink-2 hover:text-ink",
                      id === "wallet" && !walletOk && "cursor-not-allowed opacity-50",
                    )}
                  >
                    <Icon size={18} /> {label}
                  </button>
                ))}
              </div>

              {tab === "card" ? (
                <div role="tabpanel">
                  <MirchiPayHeader className="mb-4" />
                  {cards.length > 0 ? (
                    <div className="mb-4 grid gap-3">
                      {cards.map((c) => (
                        <ChoiceCard key={c.id} name="card" checked={cardChoice === c.id} onChange={() => setCardChoice(c.id)}>
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="text-[0.9375rem] font-medium">{c.brand} ending {c.last4}</span>
                            <span className="text-sm tabular-nums text-ink-2">Expires {String(c.expMonth).padStart(2, "0")}/{String(c.expYear).slice(-2)}</span>
                          </span>
                        </ChoiceCard>
                      ))}
                      <ChoiceCard name="card" checked={cardChoice === "new"} onChange={() => setCardChoice("new")}>
                        <span className="text-[0.9375rem] font-medium">Use a new card</span>
                      </ChoiceCard>
                    </div>
                  ) : null}
                  {cardChoice === "new" ? <CardForm value={card} onChange={setCard} errors={cardErrors} idPrefix="pay" /> : null}
                </div>
              ) : (
                <div role="tabpanel" className="rounded-2xl bg-paper-2 p-5">
                  <p className="text-sm text-ink-2">Wallet balance</p>
                  <p className="font-display mt-1 text-3xl tabular-nums">{formatPrice(walletBalance)}</p>
                  <p className="mt-2 text-sm text-ink-2">{formatPrice(link.total)} will be taken from your wallet.</p>
                </div>
              )}
              {!walletOk ? (
                <p className="mt-4 text-sm text-ink-2">
                  Your wallet balance is {formatPrice(walletBalance)}, which doesn&rsquo;t cover this order.{" "}
                  <Link to="/account/wallet" className="font-medium text-ink underline underline-offset-4">Top up your wallet</Link>
                </p>
              ) : null}
              {error ? <div className="mt-5"><FormError>{error}</FormError></div> : null}
            </Panel>
          </div>
        </div>

        <aside className="rounded-3xl bg-card p-6 shadow-[var(--shadow-card)] lg:sticky lg:top-24">
          <h2 className="font-display text-2xl">Order summary</h2>
          <ul className="mt-5 space-y-4">
            {link.lines.map((l) => (
              <li key={l.sku} className="flex gap-3.5">
                <span className="relative shrink-0">
                  <img src={l.image} alt="" className="img-outline size-16 rounded-xl bg-paper-2 object-cover" />
                  <span className="absolute -top-2 -right-2 grid min-w-5 place-items-center rounded-full bg-ink px-1 text-[0.6875rem] leading-5 font-medium text-paper tabular-nums">{l.qty}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <Link to="/p/$slug" params={{ slug: l.productSlug }} className="block truncate text-[0.9375rem] font-medium hover:underline hover:underline-offset-4">
                    {l.name}
                  </Link>
                  <span className="block truncate text-sm text-ink-2">{optionsLabel(l.options)}</span>
                </span>
                <span className="text-[0.9375rem] tabular-nums">{formatPrice(l.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-6 space-y-3 border-t border-line pt-5">
            <SummaryRow label="Subtotal" value={formatPrice(link.subtotal)} />
            <SummaryRow label={`Shipping · ${link.shippingMethod.label}`} value={link.shippingCost === 0 ? "Free" : formatPrice(link.shippingCost)} tone={link.shippingCost === 0 ? "moss" : undefined} />
            <SummaryRow label="GST (included)" value={formatPrice(link.tax)} />
            <SummaryRow label="Total" value={formatPrice(link.total)} strong className="border-t border-line pt-4" />
          </dl>
          <Button type="submit" form="pay-form" size="lg" full disabled={pending || left === 0} className="mt-6">
            {pending ? "Processing payment…" : `Pay ${formatPrice(link.total)}`}
          </Button>
          <Button variant="ghost" full disabled={pending} className="mt-2" onClick={() => setDeclineOpen(true)}>
            Decline request
          </Button>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-3">
            <LockSimpleIcon size={13} /> Payments are processed securely by Mirchi Pay
          </p>
        </aside>
      </form>

      <Dialog
        open={declineOpen}
        onClose={() => setDeclineOpen(false)}
        title="Decline this request?"
        description={`${who(link)} will be told you declined. Nothing will be charged, and the items stay in your bag.`}
      >
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={() => setDeclineOpen(false)}>Go back</Button>
          <Button variant="accent" disabled={declining} onClick={decline}>{declining ? "Declining…" : "Decline"}</Button>
        </div>
      </Dialog>
    </Container>
  )
}
