import type { ReactNode } from "react"
import { cn } from "./cn"

const tones = {
  neutral: "bg-paper-2 text-ink-2",
  clay: "bg-clay-soft text-clay-dark",
  moss: "bg-moss-soft text-moss",
  danger: "bg-danger-soft text-danger",
  ink: "bg-ink text-paper",
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: keyof typeof tones; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium tracking-wide", tones[tone], className)}>
      {children}
    </span>
  )
}
