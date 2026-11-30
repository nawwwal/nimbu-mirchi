import { useState } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import { LockSimpleIcon, TrashIcon } from "@phosphor-icons/react"
import { getCart, removeFromCart, updateCartItem } from "@/server/fns/cart"
import { getQuote } from "@/server/fns/checkout"
import { formatPrice } from "@/data/catalog"
import { Container } from "@/components/ui/container"
import { buttonClass } from "@/components/ui/button"
import { Price } from "@/components/ui/price"
import { cn } from "@/components/ui/cn"
import { EmptyState, CategoryChips } from "@/components/shop/empty-state"
import { QtyStepper } from "@/components/commerce/qty-stepper"
import { FreeShippingBar, SummaryRow } from "@/components/commerce/order-summary"
import { PageHeader } from "@/components/commerce/panel"
import { errMsg, optionsLabel } from "@/components/commerce/format"
import { useViewer } from "@/components/layout/viewer"
import { useToast } from "@/components/ui/toast"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/cart")({
  loader: async () => {
    const [cart, quote] = await Promise.all([getCart(), getQuote({ data: {} })])
    return { cart, threshold: quote.freeShippingThreshold }
  },
  head: () => pageHead({ title: "Your bag", description: "Review the pieces in your bag before checkout." }),
  component: CartPage,
})

function CartPage() {
  const data = Route.useLoaderData()
  const { setCartCount } = useViewer()
  const toast = useToast()
  const [cart, setCart] = useState(data.cart)
  const [busy, setBusy] = useState<string | null>(null)

  async function run(sku: string, fn: () => Promise<typeof cart>) {
    setBusy(sku)
    try {
      const next = await fn()
      setCart(next)
      setCartCount(next.itemCount)
    } catch (e) {
      toast(errMsg(e), "error")
    } finally {
      setBusy(null)
    }
  }

  if (cart.lines.length === 0) {
    return (
      <Container className="py-16 sm:py-24">
        <EmptyState title="Your bag is empty" body="Nothing here yet. Find something you love and it will wait for you here.">
          <Link to="/" className={buttonClass({ size: "lg", className: "mt-6" })}>Continue shopping</Link>
          <CategoryChips />
        </EmptyState>
      </Container>
    )
  }

  const free = cart.subtotal >= data.threshold

  return (
    <Container className="pt-10 sm:pt-14">
      <PageHeader
        title="Your bag"
        intro={`${cart.itemCount} ${cart.itemCount === 1 ? "item" : "items"}`}
        action={<Link to="/" className="text-[0.9375rem] text-ink-2 underline underline-offset-4 hover:text-ink">Continue shopping</Link>}
      />
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_24rem] lg:gap-12">
        <ul className="divide-y divide-line border-y border-line">
          {cart.lines.map((l) => {
            const pending = busy === l.sku
            return (
              <li key={l.sku} className={cn("grid grid-cols-[6rem_1fr] gap-x-4 gap-y-3 py-5 transition-opacity duration-150 sm:grid-cols-[8rem_1fr] sm:gap-x-6", pending && "opacity-60")}>
                <Link to="/p/$slug" params={{ slug: l.productSlug }} className="block">
                  <img src={l.image} alt="" className="img-outline aspect-square w-full rounded-2xl bg-paper-2 object-cover" />
                </Link>
                <div className="flex min-w-0 flex-col">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <Link to="/p/$slug" params={{ slug: l.productSlug }} className="font-display block truncate text-xl leading-snug hover:underline hover:underline-offset-4">
                        {l.name}
                      </Link>
                      {optionsLabel(l.options) ? <p className="mt-0.5 text-sm text-ink-2">{optionsLabel(l.options)}</p> : null}
                      <Price cents={l.unitPrice} className="mt-1 text-sm text-ink-2" />
                    </div>
                    <p className="text-[0.9375rem] font-medium tabular-nums">{formatPrice(l.lineTotal)}</p>
                  </div>
                  {l.issue ? (
                    <p role="alert" className="mt-2 inline-flex w-fit rounded-full bg-clay-soft px-3 py-1 text-sm text-clay-dark">{l.issue}</p>
                  ) : null}
                  <div className="mt-auto flex items-center justify-between gap-3 pt-3">
                    <QtyStepper
                      label={l.name}
                      qty={l.qty}
                      max={Math.max(l.qty, Math.min(l.available, 20))}
                      disabled={pending}
                      onChange={(n) => run(l.sku, () => updateCartItem({ data: { sku: l.sku, qty: n } }))}
                    />
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => run(l.sku, () => removeFromCart({ data: { sku: l.sku } }))}
                      className="relative inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm text-ink-2 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-paper-2 hover:text-ink active:scale-[0.96]"
                    >
                      <TrashIcon size={16} /> Remove
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>

        <aside className="rounded-3xl bg-card p-6 shadow-[var(--shadow-card)] lg:sticky lg:top-24">
          <h2 className="font-display text-2xl">Order summary</h2>
          <div className="mt-5">
            <FreeShippingBar subtotal={cart.subtotal} threshold={data.threshold} />
          </div>
          <dl className="mt-5 space-y-3">
            <SummaryRow label="Subtotal" value={formatPrice(cart.subtotal)} />
            <SummaryRow label="Shipping" value={free ? "Free" : "Calculated at checkout"} tone={free ? "moss" : undefined} />
            <SummaryRow label="Tax" value="Calculated at checkout" />
          </dl>
          {cart.hasIssues ? (
            <p role="alert" className="mt-5 rounded-xl bg-clay-soft px-4 py-3 text-sm text-clay-dark">
              Some items need your attention before you can check out. Adjust the quantities above.
            </p>
          ) : null}
          <Link
            to="/checkout"
            aria-disabled={cart.hasIssues}
            onClick={(e) => cart.hasIssues && e.preventDefault()}
            className={buttonClass({ size: "lg", full: true, className: cn("mt-6", cart.hasIssues && "pointer-events-none opacity-50") })}
          >
            Checkout
          </Link>
          <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-3">
            <LockSimpleIcon size={13} /> Secure checkout by Mirchi Pay
          </p>
        </aside>
      </div>
    </Container>
  )
}
