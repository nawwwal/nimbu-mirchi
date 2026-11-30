import { useState, type ReactNode } from "react"
import { Link, useRouter } from "@tanstack/react-router"
import { CheckIcon, CopyIcon } from "@phosphor-icons/react"
import { signOut } from "@/server/fns/auth"
import { formatPrice } from "@/data/catalog"
import { Input } from "@/components/ui/field"
import { cn } from "@/components/ui/cn"
import { useToast } from "@/components/ui/toast"
import { useViewer } from "@/components/layout/viewer"
import { StatusBadge } from "@/components/commerce/order-timeline"
import { formatDate } from "@/components/commerce/format"
import { Badge } from "@/components/ui/badge"
import type { OrderView } from "@/server/shop/orders"
import type { PaymentLinkView } from "@/server/shop/payment-links"

export function AccountHeading({ title, intro, action }: { title: string; intro?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="font-display text-3xl leading-tight sm:text-4xl">{title}</h2>
        {intro ? <p className="mt-2 max-w-xl text-ink-2">{intro}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function SubHeading({ title, intro, action }: { title: string; intro?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 className="font-display text-2xl leading-tight">{title}</h3>
        {intro ? <p className="mt-1 max-w-xl text-sm text-ink-2">{intro}</p> : null}
      </div>
      {action}
    </div>
  )
}

export function useSignOut() {
  const router = useRouter()
  const { refresh } = useViewer()
  const toast = useToast()
  return async () => {
    try {
      await signOut()
    } catch {
      /* the cookie is cleared server side either way */
    }
    await refresh()
    toast("You've been signed out.")
    await router.navigate({ to: "/" })
  }
}

export function CopyButton({ value, label = "Copy", className }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false)
  const toast = useToast()
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setDone(true)
          toast("Copied to your clipboard.")
          setTimeout(() => setDone(false), 1800)
        } catch {
          toast("Couldn't copy automatically. Select the text and copy it instead.", "error")
        }
      }}
      className={cn(
        "relative inline-flex h-10 items-center gap-1.5 rounded-full bg-card px-4 text-sm font-medium shadow-[inset_0_0_0_1px_var(--color-line)] transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-paper-2 active:scale-[0.96]",
        className,
      )}
    >
      {done ? <CheckIcon size={15} weight="bold" className="text-moss" /> : <CopyIcon size={15} />}
      {done ? "Copied" : label}
    </button>
  )
}

export function MoneyInput({ value, onChange, id, placeholder, ariaLabel, className }: { value: string; onChange: (v: string) => void; id?: string; placeholder?: string; ariaLabel?: string; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <span aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-3">₹</span>
      <Input id={id} inputMode="decimal" aria-label={ariaLabel} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, "").slice(0, 9))} className="pl-7 tabular-nums" />
    </div>
  )
}

export function rupeesToPaise(v: string): number | null {
  if (v.trim() === "") return null
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0) return NaN
  return Math.round(n * 100)
}
export function paiseToRupees(c: number | null) {
  if (c == null) return ""
  return (c / 100).toFixed(c % 100 === 0 ? 0 : 2)
}

export function OrderRow({ order }: { order: OrderView }) {
  const shown = order.items.slice(0, 3)
  return (
    <Link
      to="/orders/$number"
      params={{ number: order.number }}
      className="group flex items-center gap-4 rounded-2xl bg-card p-3 pr-5 shadow-[inset_0_0_0_1px_var(--color-line)] transition-[box-shadow,background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-paper active:scale-[0.995] sm:gap-5"
    >
      <span className="flex shrink-0 -space-x-3">
        {shown.map((i) => (
          <img key={i.sku} src={i.image} alt="" className="size-14 rounded-xl border-2 border-card bg-paper-2 object-cover sm:size-16" />
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[0.9375rem] font-medium">{order.number}</span>
          <StatusBadge status={order.status} />
        </span>
        <span suppressHydrationWarning className="mt-0.5 block truncate text-sm text-ink-2">
          {formatDate(order.createdAt)} · {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
          {order.clientName ? ` · via ${order.clientName}` : ""}
        </span>
      </span>
      <span className="text-[0.9375rem] font-medium tabular-nums">{formatPrice(order.total)}</span>
    </Link>
  )
}

export function Notice({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl bg-paper-2 px-5 py-4 text-[0.9375rem] text-ink-2">{children}</div>
}

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-paper-2 px-6 py-12 text-center">
      <h3 className="font-display text-2xl">{title}</h3>
      <p className="mx-auto mt-2 max-w-sm text-ink-2">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

type PaymentRequest = PaymentLinkView

const REQUEST_STATUS: Record<PaymentRequest["status"], { label: string; tone: "clay" | "moss" | "neutral" }> = {
  open: { label: "Waiting for you", tone: "clay" },
  paid: { label: "Paid", tone: "moss" },
  declined: { label: "Declined", tone: "neutral" },
  cancelled: { label: "Withdrawn", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
}

/** One payment request an agent sent the account owner. Open ones link to the pay page. */
export function PaymentRequestRow({ request }: { request: PaymentRequest }) {
  const shown = request.lines.slice(0, 3)
  const s = REQUEST_STATUS[request.status]
  const body = (
    <>
      <span className="flex shrink-0 -space-x-3">
        {shown.map((i) => (
          <img key={i.sku} src={i.image} alt="" className="size-14 rounded-xl border-2 border-card bg-paper-2 object-cover sm:size-16" />
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[0.9375rem] font-medium">{request.agent ?? "Payment request"}</span>
          <Badge tone={s.tone}>{s.label}</Badge>
        </span>
        <span suppressHydrationWarning className="mt-0.5 block truncate text-sm text-ink-2">
          {formatDate(request.createdAt)} · {request.itemCount} {request.itemCount === 1 ? "item" : "items"}
          {request.orderNumber ? ` · ${request.orderNumber}` : ""}
          {request.note ? ` · ${request.note}` : ""}
        </span>
      </span>
      <span className="text-right">
        <span className="block text-[0.9375rem] font-medium tabular-nums">{formatPrice(request.total)}</span>
        {request.status === "open" ? <span className="text-sm font-medium text-clay-dark">Review and pay</span> : null}
      </span>
    </>
  )
  const cls =
    "group flex items-center gap-4 rounded-2xl bg-card p-3 pr-5 shadow-[inset_0_0_0_1px_var(--color-line)] transition-[box-shadow,background-color,transform] duration-150 ease-[var(--ease-out)] sm:gap-5"
  if (request.status === "open")
    return (
      <Link to="/pay/$id" params={{ id: request.id }} className={cn(cls, "hover:bg-paper active:scale-[0.995] shadow-[inset_0_0_0_1.5px_var(--color-clay)]")}>
        {body}
      </Link>
    )
  if (request.orderNumber)
    return (
      <Link to="/orders/$number" params={{ number: request.orderNumber }} className={cn(cls, "hover:bg-paper active:scale-[0.995]")}>
        {body}
      </Link>
    )
  return <div className={cn(cls, "opacity-80")}>{body}</div>
}
