import type { ReactNode } from "react"
import { cn } from "@/components/ui/cn"

export function Panel({ children, className, as: Tag = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" }) {
  return <Tag className={cn("rounded-3xl bg-card p-5 shadow-[var(--shadow-card)] sm:p-7", className)}>{children}</Tag>
}

export function PanelTitle({ step, title, action }: { step?: number; title: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <h2 className="font-display flex items-center gap-3 text-2xl leading-tight">
        {step ? (
          <span className="grid size-7 place-items-center rounded-full bg-ink font-sans text-sm text-paper tabular-nums">{step}</span>
        ) : null}
        {title}
      </h2>
      {action}
    </div>
  )
}

export function PageHeader({ eyebrow, title, intro, action }: { eyebrow?: string; title: string; intro?: string; action?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 sm:mb-10">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-clay-dark">{eyebrow}</p> : null}
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">{title}</h1>
        {intro ? <p className="mt-3 max-w-xl text-ink-2">{intro}</p> : null}
      </div>
      {action}
    </header>
  )
}

export function FormError({ children }: { children?: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
      {children}
    </p>
  )
}

export function FieldError({ children, id }: { children?: ReactNode; id?: string }) {
  if (!children) return null
  return (
    <span id={id} role="alert" className="mt-1.5 block text-xs text-danger">
      {children}
    </span>
  )
}

/** Selectable card used for addresses, shipping methods and payment methods. */
export function ChoiceCard({
  name,
  checked,
  onChange,
  disabled,
  children,
  className,
}: {
  name: string
  checked: boolean
  onChange: () => void
  disabled?: boolean
  children: ReactNode
  className?: string
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer items-start gap-3 rounded-2xl bg-card p-4 transition-[box-shadow,background-color] duration-150 ease-[var(--ease-out)]",
        checked ? "shadow-[inset_0_0_0_2px_var(--color-ink)]" : "shadow-[inset_0_0_0_1px_var(--color-line)] hover:shadow-[inset_0_0_0_1px_var(--color-ink-3)]",
        disabled && "cursor-not-allowed opacity-55",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-clay",
        className,
      )}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} disabled={disabled} className="sr-only" />
      <span
        aria-hidden
        className={cn(
          "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full transition-[box-shadow] duration-150",
          checked ? "shadow-[inset_0_0_0_2px_var(--color-ink)]" : "shadow-[inset_0_0_0_1px_var(--color-ink-3)]",
        )}
      >
        <span className={cn("size-2.5 rounded-full bg-ink transition-transform duration-150 ease-[var(--ease-out)]", checked ? "scale-100" : "scale-0")} />
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  )
}
