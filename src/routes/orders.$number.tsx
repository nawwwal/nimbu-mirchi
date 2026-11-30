import { countryName } from "@/components/commerce/address-form"
import { useEffect, useState } from "react"
import { Link, createFileRoute, redirect } from "@tanstack/react-router"
import { CheckCircleIcon } from "@phosphor-icons/react"
import { cancelOrder, getOrder, requestRefund } from "@/server/fns/orders"
import { formatPrice } from "@/data/catalog"
import { Container } from "@/components/ui/container"
import { Button, buttonClass } from "@/components/ui/button"
import { Dialog } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/field"
import { Badge } from "@/components/ui/badge"
import { SummaryRow } from "@/components/commerce/order-summary"
import { FormError, Panel } from "@/components/commerce/panel"
import { OrderTimeline, StatusBadge } from "@/components/commerce/order-timeline"
import { errMsg, formatDate, optionsLabel } from "@/components/commerce/format"
import { useToast } from "@/components/ui/toast"
import { useViewer } from "@/components/layout/viewer"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/orders/$number")({
  validateSearch: (s: Record<string, unknown>): { placed?: 1 } => (s.placed === 1 || s.placed === "1" ? { placed: 1 } : {}),
  beforeLoad: ({ context, location }) => {
    if (!context.viewer.user) throw redirect({ to: "/signin", search: { redirect: location.href } })
  },
  loader: ({ params }) => getOrder({ data: { number: params.number } }),
  head: ({ params }) => pageHead({ title: `Order ${params.number}`, description: "Track your Nimbu Mirchi order." }),
  errorComponent: OrderMissing,
  component: OrderPage,
})

function OrderMissing() {
  return (
    <Container className="py-24 text-center">
      <h1 className="font-display text-4xl">We can&rsquo;t find that order</h1>
      <p className="mx-auto mt-3 max-w-md text-ink-2">It may belong to a different account. You can find all of your orders in your account.</p>
      <Link to="/account/orders" className={buttonClass({ size: "lg", className: "mt-8" })}>View your orders</Link>
    </Container>
  )
}

function OrderPage() {
  const initial = Route.useLoaderData()
  const { placed } = Route.useSearch()
  const toast = useToast()
  const { refresh } = useViewer()
  const [order, setOrder] = useState(initial)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [refundSku, setRefundSku] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => setOrder(initial), [initial])

  // Orders move along on their own; keep the page current while it's in progress.
  useEffect(() => {
    if (!["paid", "processing", "shipped"].includes(order.status)) return
    const t = setInterval(() => {
      getOrder({ data: { number: order.number } }).then(setOrder, () => {})
    }, 15000)
    return () => clearInterval(t)
  }, [order.number, order.status])

  async function doCancel() {
    setPending(true)
    setError(undefined)
    try {
      const next = await cancelOrder({ data: { number: order.number } })
      setOrder(next)
      setConfirmCancel(false)
      void refresh()
      toast(next.refundedTo ? `Order cancelled. Refunded to ${next.refundedTo}.` : "Your order has been cancelled.")
    } catch (e) {
      setError(errMsg(e))
    }
    setPending(false)
  }

  async function doRefund() {
    if (!refundSku) return
    if (reason.trim().length < 3) {
      setError("Tell us a little about why you're returning this item.")
      return
    }
    setPending(true)
    setError(undefined)
    try {
      const next = await requestRefund({ data: { number: order.number, sku: refundSku, reason: reason.trim() } })
      setOrder(next)
      setRefundSku(null)
      setReason("")
      toast("Return request sent. We'll email you the next steps.")
    } catch (e) {
      setError(errMsg(e))
    }
    setPending(false)
  }

  const a = order.shippingAddress
  const closed = order.status === "cancelled" || order.status === "refunded"
  const refundFor = (sku: string) => order.refundRequests.find((r) => r.sku === sku)
  const refundItem = order.items.find((i) => i.sku === refundSku)

  return (
    <Container className="pt-10 sm:pt-14">
      {placed && !closed ? (
        <div className="rise-in mb-10 rounded-3xl bg-moss-soft px-6 py-8 text-center sm:px-10 sm:py-10">
          <CheckCircleIcon size={40} weight="fill" className="mx-auto text-moss" />
          <h1 className="font-display mt-3 text-4xl leading-tight sm:text-5xl">Thank you for your order</h1>
          <p className="mx-auto mt-3 max-w-md text-ink-2">
            Your payment went through and order <strong className="font-semibold text-ink">{order.number}</strong> is confirmed. We&rsquo;ll start packing it right away.
          </p>
        </div>
      ) : (
        <header className="mb-8 sm:mb-10">
          <nav aria-label="Breadcrumb" className="mb-4 text-sm text-ink-3">
            <Link to="/account/orders" className="hover:text-ink">Your orders</Link>
            <span className="mx-2">/</span>
            <span className="text-ink-2">{order.number}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <h1 className="font-display text-4xl leading-tight sm:text-5xl">Order {order.number}</h1>
            <StatusBadge status={order.status} />
          </div>
          <p suppressHydrationWarning className="mt-2 text-ink-2">
            Placed {formatDate(order.createdAt, { month: "long", day: "numeric", year: "numeric" })}
            {order.clientName ? ` by ${order.clientName} on your behalf` : ""}
          </p>
        </header>
      )}

      <div className="grid items-start gap-8 lg:grid-cols-[1fr_24rem] lg:gap-12">
        <div className="space-y-6">
          <Panel>
            <h2 className="font-display mb-5 text-2xl">{closed ? "Order status" : "Delivery progress"}</h2>
            {closed ? (
              <div>
                <StatusBadge status={order.status} />
                <p className="mt-3 text-[0.9375rem] text-ink-2">
                  {order.status === "cancelled" ? "This order was cancelled." : "This order was refunded."}{order.refundedTo ? ` The full amount went back to ${order.refundedTo}.` : ""}
                </p>
              </div>
            ) : (
              <OrderTimeline status={order.status} />
            )}
          </Panel>

          <Panel>
            <h2 className="font-display mb-2 text-2xl">
              {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
            </h2>
            <ul className="divide-y divide-line">
              {order.items.map((i) => {
                const req = refundFor(i.sku)
                return (
                  <li key={i.sku} className="flex gap-4 py-4">
                    <Link to="/p/$slug" params={{ slug: i.productSlug }} className="shrink-0">
                      <img src={i.image} alt="" className="img-outline size-20 rounded-2xl bg-paper-2 object-cover sm:size-24" />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <Link to="/p/$slug" params={{ slug: i.productSlug }} className="font-display block truncate text-lg leading-snug hover:underline hover:underline-offset-4">{i.name}</Link>
                          {optionsLabel(i.options) ? <p className="text-sm text-ink-2">{optionsLabel(i.options)}</p> : null}
                          <p className="mt-1 text-sm tabular-nums text-ink-2">Qty {i.qty} · {formatPrice(i.unitPrice)} each</p>
                        </div>
                        <p className="text-[0.9375rem] font-medium tabular-nums">{formatPrice(i.lineTotal)}</p>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {req ? <Badge tone="clay">Return requested</Badge> : null}
                        {order.canRequestRefund && !req ? (
                          <button
                            type="button"
                            onClick={() => {
                              setError(undefined)
                              setRefundSku(i.sku)
                            }}
                            className="text-sm text-ink-2 underline underline-offset-4 hover:text-ink"
                          >
                            Request a return
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          </Panel>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24">
          <Panel>
            <h2 className="font-display text-2xl">Payment</h2>
            <dl className="mt-5 space-y-3">
              <SummaryRow label="Subtotal" value={formatPrice(order.subtotal)} />
              <SummaryRow label={order.shippingMethod.label} value={order.shippingCost === 0 ? "Free" : formatPrice(order.shippingCost)} tone={order.shippingCost === 0 ? "moss" : undefined} />
              <SummaryRow label="GST (included)" value={formatPrice(order.tax)} />
              <SummaryRow label="Total" value={formatPrice(order.total)} strong className="border-t border-line pt-4" />
            </dl>
            <p className="mt-4 text-sm text-ink-2">Paid with {order.payment}</p>
            {order.refundedTo ? <p className="mt-1 text-sm text-ink-2">Refunded to {order.refundedTo}</p> : null}
          </Panel>
          <Panel>
            <h2 className="font-display text-2xl">Delivering to</h2>
            <address className="mt-4 text-[0.9375rem] leading-relaxed text-ink-2 not-italic">
              <span className="font-medium text-ink">{a.fullName}</span>
              <br />
              {a.line1}
              {a.line2 ? <><br />{a.line2}</> : null}
              <br />
              {a.city}, {a.region} {a.postalCode}
              <br />
              {countryName(a.country)}
            </address>
          </Panel>
          {order.canCancel ? (
            <div>
              <Button variant="secondary" size="lg" full onClick={() => { setError(undefined); setConfirmCancel(true) }}>Cancel order</Button>
              <p className="mt-2 text-center text-xs text-ink-3">You can cancel until your order ships.</p>
            </div>
          ) : null}
          <Link to="/" className={buttonClass({ variant: "ghost", size: "lg", full: true })}>Continue shopping</Link>
        </aside>
      </div>

      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title="Cancel this order?" description={`Order ${order.number} will be cancelled and your ${order.paidWith === "wallet" ? "wallet will be credited" : "payment refunded through Razorpay"} in full.`}>
        <div className="space-y-4">
          <FormError>{error}</FormError>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setConfirmCancel(false)}>Keep my order</Button>
            <Button variant="accent" disabled={pending} onClick={doCancel}>{pending ? "Cancelling…" : "Cancel order"}</Button>
          </div>
        </div>
      </Dialog>

      <Dialog open={!!refundSku} onClose={() => setRefundSku(null)} title="Request a return" description={refundItem ? `Tell us what's wrong with the ${refundItem.name}.` : undefined}>
        <div className="space-y-4">
          <FormError>{error}</FormError>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Reason for return</span>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} placeholder="It arrived chipped, it's the wrong size…" />
          </label>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setRefundSku(null)}>Not now</Button>
            <Button disabled={pending} onClick={doRefund}>{pending ? "Sending…" : "Send request"}</Button>
          </div>
        </div>
      </Dialog>
    </Container>
  )
}
