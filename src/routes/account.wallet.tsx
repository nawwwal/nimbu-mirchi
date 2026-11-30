import { useState } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import { PlusIcon, RobotIcon } from "@phosphor-icons/react"
import { getWallet, topUpWallet } from "@/server/fns/wallet"
import { listPaymentMethods } from "@/server/fns/account"
import { formatPrice } from "@/data/catalog"
import { Button } from "@/components/ui/button"
import { Dialog } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/components/ui/cn"
import { useToast } from "@/components/ui/toast"
import { CardForm, MirchiPayHeader } from "@/components/commerce/card-form"
import { ChoiceCard, FieldError, FormError } from "@/components/commerce/panel"
import { emptyCard, errMsg, formatDateTime, parseCard, type CardErrors } from "@/components/commerce/format"
import { AccountHeading, Empty, MoneyInput, SubHeading, dollarsToCents } from "@/components/account/parts"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/account/wallet")({
  loader: async () => {
    const [wallet, cards] = await Promise.all([getWallet(), listPaymentMethods()])
    return { wallet, cards }
  },
  head: () => pageHead({ title: "Wallet", description: "Your Nimbu Mirchi wallet balance and transaction history." }),
  component: Wallet,
})

const CHIPS = [2500, 5000, 10000, 25000]

function Wallet() {
  const data = Route.useLoaderData()
  const toast = useToast()
  const [wallet, setWallet] = useState(data.wallet)
  const [cards, setCards] = useState(data.cards)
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
        cards={cards}
        onDone={async (amount) => {
          setOpen(false)
          const [w, c] = await Promise.all([getWallet(), listPaymentMethods()])
          setWallet(w)
          setCards(c)
          toast(`${formatPrice(amount)} added to your wallet.`)
        }}
      />
    </div>
  )
}

function TopUp({ open, onClose, min, max, cards, onDone }: { open: boolean; onClose: () => void; min: number; max: number; cards: Array<{ id: string; brand: string; last4: string; expMonth: number; expYear: number }>; onDone: (amount: number) => void | Promise<void> }) {
  const [chip, setChip] = useState<number | "custom">(5000)
  const [custom, setCustom] = useState("")
  const [cardChoice, setCardChoice] = useState<string>(cards[0]?.id ?? "new")
  const [card, setCard] = useState(emptyCard)
  const [cardErrors, setCardErrors] = useState<CardErrors>({})
  const [amountError, setAmountError] = useState<string>()
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function submit() {
    setError(undefined)
    setAmountError(undefined)
    const amount = chip === "custom" ? dollarsToCents(custom) : chip
    if (amount == null || Number.isNaN(amount) || amount < min || amount > max) {
      setAmountError(`Enter an amount between ${formatPrice(min)} and ${formatPrice(max)}.`)
      return
    }
    let payment: { type: "card"; paymentMethodId: string } | { type: "card"; card: NonNullable<ReturnType<typeof parseCard> & { ok: true }>["card"] }
    if (cardChoice !== "new") payment = { type: "card", paymentMethodId: cardChoice }
    else {
      const parsed = parseCard(card)
      if (!parsed.ok) {
        setCardErrors(parsed.errors)
        return
      }
      setCardErrors({})
      payment = { type: "card", card: parsed.card }
    }
    setPending(true)
    try {
      await topUpWallet({ data: { amount, payment } })
      setCard(emptyCard)
      await onDone(amount)
    } catch (e) {
      setError(errMsg(e, "We couldn't add those funds. Please try again."))
    }
    setPending(false)
  }

  const chipClass = (on: boolean) =>
    cn(
      "h-11 rounded-full px-5 text-[0.9375rem] font-medium tabular-nums transition-[background-color,box-shadow,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96]",
      on ? "bg-ink text-paper" : "bg-card shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-paper-2",
    )

  return (
    <Dialog open={open} onClose={onClose} title="Add funds" description="Top up your wallet with a card. Funds are available straight away.">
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
          {chip === "custom" ? <MoneyInput className="mt-3" ariaLabel="Custom amount in dollars" placeholder="0.00" value={custom} onChange={setCustom} /> : null}
          <FieldError>{amountError}</FieldError>
        </fieldset>
        <div>
          <MirchiPayHeader className="mb-3" />
          {cards.length ? (
            <div className="mb-3 grid gap-2">
              {cards.map((c) => (
                <ChoiceCard key={c.id} name="topup-card" checked={cardChoice === c.id} onChange={() => setCardChoice(c.id)} className="p-3.5">
                  <span className="flex items-baseline justify-between gap-3 text-[0.9375rem]">
                    <span className="font-medium">{c.brand} ending {c.last4}</span>
                    <span className="text-sm tabular-nums text-ink-2">{String(c.expMonth).padStart(2, "0")}/{String(c.expYear).slice(-2)}</span>
                  </span>
                </ChoiceCard>
              ))}
              <ChoiceCard name="topup-card" checked={cardChoice === "new"} onChange={() => setCardChoice("new")} className="p-3.5">
                <span className="text-[0.9375rem] font-medium">Use a new card</span>
              </ChoiceCard>
            </div>
          ) : null}
          {cardChoice === "new" ? <CardForm value={card} onChange={setCard} errors={cardErrors} idPrefix="topup" /> : null}
        </div>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={pending} onClick={submit}>
            {pending ? "Adding funds…" : `Add ${chip === "custom" ? (dollarsToCents(custom) && !Number.isNaN(dollarsToCents(custom)) ? formatPrice(dollarsToCents(custom)!) : "funds") : formatPrice(chip)}`}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
