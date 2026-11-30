import type { ButtonHTMLAttributes } from "react"
import { cn } from "./cn"

export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost"
export type ButtonSize = "sm" | "md" | "lg"

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-paper hover:bg-[#21392d] disabled:bg-ink-3",
  accent: "bg-clay text-white hover:bg-clay-dark disabled:bg-ink-3",
  secondary:
    "bg-card text-ink shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-paper-2 disabled:text-ink-3",
  ghost: "bg-transparent text-ink hover:bg-paper-2 disabled:text-ink-3",
}
const sizes: Record<ButtonSize, string> = {
  sm: "h-10 px-4 text-sm",
  md: "h-11 px-5 text-[0.9375rem]",
  lg: "h-13 px-7 text-base",
}

/** Class string so links (`<Link className={buttonClass()}>`) can look like buttons. */
export function buttonClass(opts: { variant?: ButtonVariant; size?: ButtonSize; full?: boolean; className?: string } = {}) {
  const { variant = "primary", size = "md", full, className } = opts
  return cn(
    "inline-flex select-none items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap",
    "transition-[transform,background-color,box-shadow,color] duration-150 ease-[var(--ease-out)]",
    "active:scale-[0.96] disabled:pointer-events-none",
    variants[variant],
    sizes[size],
    full && "w-full",
    className,
  )
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  full?: boolean
}

export function Button({ variant, size, full, className, type = "button", ...rest }: Props) {
  return <button type={type} className={buttonClass({ variant, size, full, className })} {...rest} />
}
