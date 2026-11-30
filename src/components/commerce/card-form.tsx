import { CreditCardIcon, LockSimpleIcon } from "@phosphor-icons/react"
import { Input } from "@/components/ui/field"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/components/ui/cn"
import { FieldError } from "./panel"
import { detectBrand, formatCardNumber, formatExpiry, type CardErrors, type CardState } from "./format"

const brandTone: Record<string, string> = {
  Visa: "bg-[#1f3a8a] text-white",
  Mastercard: "bg-[#c2410c] text-white",
  "American Express": "bg-[#0e7490] text-white",
  Discover: "bg-[#ea8a1f] text-white",
}

export function MirchiPayHeader({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", className)}>
      <p className="flex items-center gap-2 text-sm font-medium">
        <span className="grid size-7 place-items-center rounded-full bg-moss-soft text-moss">
          <LockSimpleIcon size={14} weight="fill" />
        </span>
        Mirchi Pay
        <span className="font-normal text-ink-3">· Secured payment</span>
      </p>
    </div>
  )
}

/** Card number, expiry and security code with live formatting and brand detection. */
export function CardForm({
  value,
  onChange,
  errors = {},
  saveLabel = "Save this card for next time",
  showSave = true,
  idPrefix = "card",
}: {
  value: CardState
  onChange: (next: CardState) => void
  errors?: CardErrors
  saveLabel?: string
  showSave?: boolean
  idPrefix?: string
}) {
  const brand = detectBrand(value.number.replace(/\D/g, ""))
  const label = "mb-1.5 block text-sm font-medium"

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={`${idPrefix}-number`} className={label}>Card number</label>
        <div className="relative">
          <Input
            id={`${idPrefix}-number`}
            name="cc-number"
            inputMode="numeric"
            autoComplete="cc-number"
            placeholder="1234 1234 1234 1234"
            value={value.number}
            aria-invalid={!!errors.number}
            aria-describedby={errors.number ? `${idPrefix}-number-err` : undefined}
            onChange={(e) => onChange({ ...value, number: formatCardNumber(e.target.value) })}
            className="pr-24 tabular-nums"
          />
          <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2">
            {brand ? (
              <span className={cn("rounded-md px-2 py-1 text-[0.6875rem] font-semibold tracking-wide", brandTone[brand])}>
                {brand === "American Express" ? "AMEX" : brand.toUpperCase()}
              </span>
            ) : (
              <CreditCardIcon size={20} className="text-ink-3" />
            )}
          </span>
        </div>
        <FieldError id={`${idPrefix}-number-err`}>{errors.number}</FieldError>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${idPrefix}-exp`} className={label}>Expiry</label>
          <Input
            id={`${idPrefix}-exp`}
            name="cc-exp"
            inputMode="numeric"
            autoComplete="cc-exp"
            placeholder="MM / YY"
            value={value.exp}
            aria-invalid={!!errors.exp}
            onChange={(e) => onChange({ ...value, exp: formatExpiry(e.target.value, value.exp) })}
            className="tabular-nums"
          />
          <FieldError>{errors.exp}</FieldError>
        </div>
        <div>
          <label htmlFor={`${idPrefix}-cvc`} className={label}>Security code</label>
          <Input
            id={`${idPrefix}-cvc`}
            name="cc-csc"
            inputMode="numeric"
            autoComplete="cc-csc"
            placeholder="CVC"
            maxLength={4}
            value={value.cvc}
            aria-invalid={!!errors.cvc}
            onChange={(e) => onChange({ ...value, cvc: e.target.value.replace(/\D/g, "").slice(0, 4) })}
            className="tabular-nums"
          />
          <FieldError>{errors.cvc}</FieldError>
        </div>
      </div>
      {showSave ? (
        <Checkbox checked={value.save} onChange={(e) => onChange({ ...value, save: e.target.checked })}>
          {saveLabel}
        </Checkbox>
      ) : null}
    </div>
  )
}
