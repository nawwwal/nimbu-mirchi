import { useState } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import { PlusIcon, RobotIcon } from "@phosphor-icons/react"
import { getWallet, startTopUp, topUpWallet } from "@/server/fns/wallet"
import { onlinePayments } from "@/server/fns/checkout"
import { formatPrice } from "@/data/catalog"
import { Button } from "@/components/ui/button"
import { Dialog } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/components/ui/cn"
import { useToast } from "@/components/ui/toast"
import { FieldError, FormError } from "@/components/commerce/panel"
import { errMsg, formatDateTime } from "@/components/commerce/format"
import { PaymentCancelled, loadRazorpay, openRazorpay } from "@/components/commerce/razorpay"
import { AccountHeading, Empty, MoneyInput, SubHeading, rupeesToPaise } from "@/components/account/parts"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/account/wallet")({
  loader: async () => {
    const [wallet, online] = await Promise.all([getWallet(), onlinePayments()])
    return { wallet, online }
  },
  head: () => pageHead({ title: "Wallet", description: "Your Nimbu Mirchi wallet balance and transaction history." }),
  component: Wallet,
})

const CHIPS = [50000, 100000, 250000, 500000]

function Wallet() {
  const data = Route.useLoaderData()
  const toast = useToast()
  const [wallet, setWallet] = useState(data.wallet)
  const [open, setOpen] = useState(false)

  return (
    <div className="space-y-10">
      <AccountHeading title="Wallet" intro="Your store balance. Use it at checkout, or let an agent you trust shop for you within the limits you set." />
      <div className="flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-ink p-7 text-paper shadow-[var(--shadow-card)] sm:p-9">
        <div>
          <p className="text-sm text-paper/70">Available balance</p>
          <p className="font-display mt-2 text-5xl tabular-nums sm:text-6xl">{formatPrice(wallet.balance)}</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-13 items-center gap-2 rounded-full bg-paper px-7 text-base font-medium text-ink transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-white active:scale-[0.96]"
        >
          <PlusIcon size={18} /> Add funds
        </button>
      </div>

      <section>
        <SubHeading title="Transactions" />
        {wallet.transactions.length ? (
          <ul className="divide-y divide-line border-y border-line">
            {wallet.transactions.map((t) => (
              <li key={t.id} className="flex items-center gap-4 py-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.9375rem] font-medium">
                    {t.orderNumber ? (
                      <Link to="/orders/$number" params={{ number: t.orderNumber }} className="hover:underline hover:underline-offset-4">{t.description}</Link>
                    ) : (
                      t.description
                    )}
                  </p>
                  <p suppressHydrationWarning className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-2">
                    {formatDateTime(t.createdAt)}
                    {t.clientName ? (
                      <Badge tone="clay" className="gap-1"><RobotIcon size={12} /> {t.clientName}</Badge>
                    ) : null}
                  </p>
                </div>
                <div className="text-right">
                  <p className={cn("text-[0.9375rem] font-medium tabular-nums", t.amount > 0 && "text-moss")}>
                    {t.amount > 0 ? "+" : "−"}{formatPrice(Math.abs(t.amount))}
                  </p>
                  <p className="text-xs tabular-nums text-ink-3">Balance {formatPrice(t.balanceAfter)}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Empty title="No activity yet" body="Add funds to your wallet and every top-up and purchase will be listed here." />
        )}
      </section>

      <TopUp
        open={open}
        onClose={() => setOpen(false)}
        min={wallet.topupMin}
        max={wallet.topupMax}
        online={data.online}
        onDone={async (amount) => {
          setOpen(false)
          setWallet(await getWallet())
          toast(`${formatPrice(amount)} added to your wallet.`)
        }}
      />
    </div>
  )
}

function TopUp({ open, onClose, min, max, online, onDone }: { open: boolean; onClose: () => void; min: number; max: number; online: { enabled: boolean; reason: string | null }; onDone: (amount: number) => void | Promise<void> }) {
  const [chip, setChip] = useState<number | "custom">(100000)
  const [custom, setCustom] = useState("")
  const [amountError, setAmountError] = useState<string>()
  const [error, setError] = useState<string>()
  const [step, setStep] = useState<"opening" | "paying" | "adding" | null>(null)

  async function submit() {
    setError(undefined)
    setAmountError(undefined)
    const amount = chip === "custom" ? rupeesToPaise(custom) : chip
    if (amount == null || Number.isNaN(amount) || amount < min || amount > max) {
      setAmountError(`Enter an amount between ${formatPrice(min)} and ${formatPrice(max)}.`)
      return
    }
    setStep("opening")
    let razorpay: Awaited<ReturnType<typeof openRazorpay>>
    try {
      const [started] = await Promise.all([startTopUp({ data: { amount } }), loadRazorpay()])
      setStep("paying")
      razorpay = await openRazorpay(started, "Wallet top-up", setError)
    } catch (e) {
      setError(e instanceof PaymentCancelled ? e.message : errMsg(e, "We couldn't start the payment. Please try again."))
      setStep(null)
      return
    }
    setStep("adding")
    try {
      await topUpWallet({ data: { amount, razorpay } })
      await onDone(amount)
    } catch (e) {
      setError(errMsg(e, "Your payment went through but we couldn't add the funds. It will be refunded automatically."))
    }
    setStep(null)
  }

  const chipClass = (on: boolean) =>
    cn(
      "h-11 rounded-full px-5 text-[0.9375rem] font-medium tabular-nums transition-[background-color,box-shadow,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96]",
      on ? "bg-ink text-paper" : "bg-card shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-paper-2",
    )

  return (
    <Dialog open={open && step !== "paying"} onClose={onClose} title="Add funds" description="Pay through Razorpay with UPI, a card or netbanking. Funds are available straight away.">
      <div className="space-y-5">
        <FormError>{error}</FormError>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Amount</legend>
          <div className="flex flex-wrap gap-2">
            {CHIPS.map((c) => (
              <button key={c} type="button" aria-pressed={chip === c} onClick={() => setChip(c)} className={chipClass(chip === c)}>{formatPrice(c)}</button>
            ))}
            <button type="button" aria-pressed={chip === "custom"} onClick={() => setChip("custom")} className={chipClass(chip === "custom")}>Custom</button>
          </div>
          {chip === "custom" ? <MoneyInput className="mt-3" ariaLabel="Custom amount in rupees" placeholder="0" value={custom} onChange={setCustom} /> : null}
          <FieldError>{amountError}</FieldError>
        </fieldset>
        {online.enabled ? null : (
          <div className="rounded-2xl border border-dashed border-clay/40 bg-paper-2 p-4">
            <p className="text-[0.9375rem] font-medium">Online payments aren&rsquo;t switched on</p>
            <p className="mt-1 text-sm text-ink-2">{online.reason}</p>
          </div>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" disabled={step === "adding"} onClick={onClose}>Cancel</Button>
          <Button disabled={!!step || !online.enabled} onClick={submit}>
            {step === "opening" ? "Opening Razorpay…" : step === "adding" ? "Adding funds…" : `Add ${chip === "custom" ? (rupeesToPaise(custom) && !Number.isNaN(rupeesToPaise(custom)) ? formatPrice(rupeesToPaise(custom)!) : "funds") : formatPrice(chip)}`}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
