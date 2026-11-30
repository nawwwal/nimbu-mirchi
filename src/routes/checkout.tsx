import { useRef, useState, type FormEvent } from "react"
import { Link, createFileRoute, redirect, useRouter } from "@tanstack/react-router"
import { CreditCardIcon, LightningIcon, LockSimpleIcon, WalletIcon } from "@phosphor-icons/react"
import { getQuote, onlinePayments, placeOrder, startOnlinePayment } from "@/server/fns/checkout"
import { listAddresses, listPaymentMethods } from "@/server/fns/account"
import { getWallet } from "@/server/fns/wallet"
import { formatPrice } from "@/data/catalog"
import { Container } from "@/components/ui/container"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/components/ui/cn"
import { AddressForm, addressPayload, emptyAddress, validateAddress, type AddressDraft, countryName } from "@/components/commerce/address-form"
import { CardForm, MirchiPayHeader } from "@/components/commerce/card-form"
import { SummaryRow } from "@/components/commerce/order-summary"
import { ChoiceCard, FormError, Panel, PanelTitle } from "@/components/commerce/panel"
import { emptyCard, errMsg, optionsLabel, parseCard, type CardErrors } from "@/components/commerce/format"
import { useViewer } from "@/components/layout/viewer"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/checkout")({
  beforeLoad: ({ context }) => {
    if (!context.viewer.user) throw redirect({ to: "/signin", search: { redirect: "/checkout" } })
    return { user: context.viewer.user }
  },
  loader: async () => {
    const [quote, addresses, cards, wallet, online] = await Promise.all([getQuote({ data: {} }), listAddresses(), listPaymentMethods(), getWallet(), onlinePayments()])
    if (quote.lines.length === 0) throw redirect({ to: "/cart" })
    return { quote, addresses, cards, walletBalance: wallet.balance, onlineEnabled: online.enabled }
  },
  head: () => pageHead({ title: "Checkout", description: "Enter your delivery and payment details to complete your order." }),
  component: Checkout,
})

type ShippingId = "standard" | "express"
type PayTab = "online" | "card" | "wallet"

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

let razorpayScript: Promise<void> | null = null
function loadRazorpay() {
  razorpayScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script")
    script.src = "https://checkout.razorpay.com/v1/checkout.js"
    script.onload = () => resolve()
    script.onerror = () => {
      razorpayScript = null
      script.remove()
      reject(new Error("We couldn't open the payment window. Check your connection and try again."))
    }
    document.head.appendChild(script)
  })
  return razorpayScript
}

function eta(id: ShippingId) {
  return id === "express" ? "Arrives in 1 to 2 working days" : "Arrives in 4 to 6 working days"
}

function Checkout() {
  const { quote, addresses, cards, walletBalance, onlineEnabled } = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const router = useRouter()
  const { refresh } = useViewer()
  const paymentRef = useRef<HTMLDivElement>(null)

  const [addrChoice, setAddrChoice] = useState<string>(addresses[0]?.id ?? "new")
  const [newAddr, setNewAddr] = useState<AddressDraft>({ ...emptyAddress, fullName: user.name })
  const [addrErrors, setAddrErrors] = useState<ReturnType<typeof validateAddress>>({})
  const [saveAddr, setSaveAddr] = useState(true)
  const [shipping, setShipping] = useState<ShippingId>("standard")
  const primaryTab: PayTab = onlineEnabled ? "online" : "card"
  const [chosenTab, setTab] = useState<PayTab>(primaryTab)
  const [cardChoice, setCardChoice] = useState<string>(cards[0]?.id ?? "new")
  const [card, setCard] = useState(emptyCard)
  const [cardErrors, setCardErrors] = useState<CardErrors>({})
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  const option = quote.shippingOptions.find((o) => o.id === shipping) ?? quote.shippingOptions[0]
  const total = option.total
  const walletOk = walletBalance >= total
  const tab: PayTab = chosenTab === "wallet" && !walletOk ? primaryTab : chosenTab

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (pending) return
    setError(undefined)
    let hasErr = false

    let address: { addressId: string } | { address: ReturnType<typeof addressPayload>; save: boolean }
    if (addrChoice === "new") {
      const errs = validateAddress(newAddr)
      setAddrErrors(errs)
      if (Object.keys(errs).length) hasErr = true
      address = { address: addressPayload(newAddr), save: saveAddr }
    } else {
      address = { addressId: addrChoice }
    }

    if (tab === "online") {
      if (hasErr) {
        requestAnimationFrame(() => document.querySelector("[aria-invalid=true]")?.scrollIntoView({ block: "center", behavior: "smooth" }))
        return
      }
      await payOnline(address)
      return
    }

    let payment: { type: "wallet" } | { type: "card"; paymentMethodId: string } | { type: "card"; card: NonNullable<ReturnType<typeof parseCard> & { ok: true }>["card"] } = { type: "wallet" }
    if (tab === "card") {
      if (cardChoice !== "new") payment = { type: "card", paymentMethodId: cardChoice }
      else {
        const parsed = parseCard(card)
        if (!parsed.ok) {
          setCardErrors(parsed.errors)
          hasErr = true
        } else {
          setCardErrors({})
          payment = { type: "card", card: parsed.card }
        }
      }
    }
    if (hasErr) {
      requestAnimationFrame(() => document.querySelector("[aria-invalid=true]")?.scrollIntoView({ block: "center", behavior: "smooth" }))
      return
    }

    setPending(true)
    try {
      const order = await placeOrder({ data: { address, shippingMethod: shipping, payment } })
      void refresh()
      await router.navigate({ to: "/orders/$number", params: { number: order.number }, search: { placed: 1 } })
    } catch (err) {
      setError(errMsg(err, "We couldn't complete your payment. Please try again."))
      setPending(false)
      requestAnimationFrame(() => paymentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }))
    }
  }

  function failPayment(message: string) {
    setError(message)
    setPending(false)
    requestAnimationFrame(() => paymentRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }))
  }

  async function payOnline(address: Parameters<typeof placeOrder>[0]["data"]["address"]) {
    setPending(true)
    let started: Awaited<ReturnType<typeof startOnlinePayment>>
    try {
      ;[started] = await Promise.all([startOnlinePayment({ data: { shippingMethod: shipping } }), loadRazorpay()])
    } catch (err) {
      failPayment(errMsg(err, "We couldn't start the payment. Please try again."))
      return
    }
    if (!window.Razorpay) {
      failPayment("We couldn't open the payment window. Check your connection and try again.")
      return
    }
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--color-clay").trim()
    const rzp = new window.Razorpay({
      key: started.keyId,
      order_id: started.orderId,
      amount: started.amount,
      currency: started.currency,
      name: "Nimbu Mirchi",
      description: `${quote.itemCount} ${quote.itemCount === 1 ? "item" : "items"}`,
      prefill: { name: started.name, email: started.email },
      theme: { color: accent || undefined },
      modal: {
        ondismiss: () => failPayment("Payment cancelled. Nothing was charged."),
      },
      handler: async (res: RazorpayResponse) => {
        try {
          const order = await placeOrder({
            data: {
              address,
              shippingMethod: shipping,
              payment: { type: "razorpay", razorpay: { orderId: res.razorpay_order_id, paymentId: res.razorpay_payment_id, signature: res.razorpay_signature } },
            },
          })
          void refresh()
          await router.navigate({ to: "/orders/$number", params: { number: order.number }, search: { placed: 1 } })
        } catch (err) {
          failPayment(errMsg(err, "Your payment went through but we couldn't place the order. It will be refunded automatically."))
        }
      },
    })
    rzp.on("payment.failed", (r) => setError(r.error.description || "The payment failed. Try another method."))
    rzp.open()
  }

  return (
    <Container className="pt-10 pb-4 sm:pt-14">
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-ink-3">
        <Link to="/cart" className="hover:text-ink">Bag</Link>
        <span className="mx-2">/</span>
        <span className="text-ink-2">Checkout</span>
      </nav>
      <h1 className="font-display mb-8 text-4xl leading-tight sm:mb-10 sm:text-5xl">Checkout</h1>

      <form id="checkout-form" onSubmit={onSubmit} noValidate className="grid items-start gap-8 lg:grid-cols-[1fr_25rem] lg:gap-12">
        <div className="space-y-6">
          <Panel>
            <PanelTitle step={1} title="Contact" />
            <p className="text-[0.9375rem]">{user.email}</p>
            <p className="mt-1 text-sm text-ink-3">Your order confirmation and delivery updates are shown in your account.</p>
          </Panel>

          <Panel>
            <PanelTitle step={2} title="Shipping address" />
            {addresses.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {addresses.map((a) => (
                  <ChoiceCard key={a.id} name="address" checked={addrChoice === a.id} onChange={() => setAddrChoice(a.id)}>
                    <span className="block text-[0.9375rem] font-medium">{a.fullName}</span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-ink-2">
                      {a.line1}
                      {a.line2 ? `, ${a.line2}` : ""}
                      <br />
                      {a.city}, {a.region} {a.postalCode}
                      <br />
                      {countryName(a.country)}
                    </span>
                    {a.isDefault ? <span className="mt-2 inline-block text-xs font-medium text-moss">Default</span> : null}
                  </ChoiceCard>
                ))}
                <ChoiceCard name="address" checked={addrChoice === "new"} onChange={() => setAddrChoice("new")}>
                  <span className="block text-[0.9375rem] font-medium">Use a new address</span>
                  <span className="mt-0.5 block text-sm text-ink-2">Deliver somewhere else</span>
                </ChoiceCard>
              </div>
            ) : null}
            {addrChoice === "new" ? (
              <div className={cn(addresses.length > 0 && "mt-6")}>
                <AddressForm value={newAddr} onChange={setNewAddr} errors={addrErrors} idPrefix="ship" />
                <Checkbox className="mt-4" checked={saveAddr} onChange={(e) => setSaveAddr(e.target.checked)}>
                  Save this address for next time
                </Checkbox>
              </div>
            ) : null}
          </Panel>

          <Panel>
            <PanelTitle step={3} title="Shipping method" />
            <div className="grid gap-3">
              {quote.shippingOptions.map((o) => (
                <ChoiceCard key={o.id} name="shipping" checked={shipping === o.id} onChange={() => setShipping(o.id as ShippingId)}>
                  <span className="flex items-baseline justify-between gap-4">
                    <span className="text-[0.9375rem] font-medium">{o.label}</span>
                    <span className={cn("text-[0.9375rem] tabular-nums", o.cost === 0 && "text-moss")}>{o.cost === 0 ? "Free" : formatPrice(o.cost)}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-ink-2">{eta(o.id as ShippingId)}</span>
                </ChoiceCard>
              ))}
            </div>
          </Panel>

          <div ref={paymentRef} className="scroll-mt-28">
            <Panel>
              <PanelTitle step={4} title="Payment" />
              <div role="tablist" aria-label="Payment method" className="mb-5 grid grid-cols-2 gap-1 rounded-full bg-paper-2 p-1">
                {(
                  [
                    onlineEnabled ? (["online", "UPI, cards & more", LightningIcon] as const) : (["card", "Card", CreditCardIcon] as const),
                    ["wallet", "Wallet", WalletIcon] as const,
                  ]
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

              {tab === "online" ? (
                <div role="tabpanel" className="rounded-2xl bg-paper-2 p-5">
                  <p className="text-[0.9375rem] font-medium">Pay with UPI, cards, netbanking or wallets</p>
                  <p className="mt-1 text-sm text-ink-2">A secure Razorpay window opens when you pay. You come straight back here once it&rsquo;s done.</p>
                </div>
              ) : tab === "card" ? (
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
                  <p className="mt-2 text-sm text-ink-2">{formatPrice(total)} will be taken from your wallet.</p>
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
            {quote.lines.map((l) => (
              <li key={l.sku} className="flex gap-3.5">
                <span className="relative shrink-0">
                  <img src={l.image} alt="" className="img-outline size-16 rounded-xl bg-paper-2 object-cover" />
                  <span className="absolute -top-2 -right-2 grid min-w-5 place-items-center rounded-full bg-ink px-1 text-[0.6875rem] leading-5 font-medium text-paper tabular-nums">{l.qty}</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.9375rem] font-medium">{l.name}</span>
                  <span className="block truncate text-sm text-ink-2">{optionsLabel(l.options)}</span>
                </span>
                <span className="text-[0.9375rem] tabular-nums">{formatPrice(l.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-6 space-y-3 border-t border-line pt-5">
            <SummaryRow label="Subtotal" value={formatPrice(quote.subtotal)} />
            <SummaryRow label={`Shipping · ${option.label}`} value={option.cost === 0 ? "Free" : formatPrice(option.cost)} tone={option.cost === 0 ? "moss" : undefined} />
            <SummaryRow label="GST (included)" value={formatPrice(option.tax)} />
            <SummaryRow label="Total" value={formatPrice(total)} strong className="border-t border-line pt-4" />
          </dl>
          <Button type="submit" form="checkout-form" size="lg" full disabled={pending || quote.hasIssues} className="mt-6">
            {pending ? (tab === "online" ? "Waiting for payment…" : "Processing payment…") : `Pay ${formatPrice(total)}`}
          </Button>
          {quote.hasIssues ? (
            <p role="alert" className="mt-3 text-sm text-clay-dark">
              An item in your bag is no longer available in the quantity you chose. <Link to="/cart" className="underline underline-offset-4">Review your bag</Link>
            </p>
          ) : null}
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-3">
            <LockSimpleIcon size={13} /> {tab === "online" ? "Payments are processed securely by Razorpay" : "Payments are processed securely by Mirchi Pay"}
          </p>
        </aside>
      </form>
    </Container>
  )
}
