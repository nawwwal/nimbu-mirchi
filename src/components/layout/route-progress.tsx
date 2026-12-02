import { useRouterState } from "@tanstack/react-router"
import { cn } from "@/components/ui/cn"

export function RouteProgress() {
  const pending = useRouterState({ select: (s) => s.status === "pending" })
  return (
    <div
      aria-hidden
      className={cn(
        "pointer-events-none fixed inset-x-0 top-0 z-[70] h-0.5 origin-left bg-clay",
        pending
          ? "scale-x-[0.85] opacity-100 transition-[transform,opacity] delay-150 duration-[2400ms] ease-[var(--ease-out)]"
          : "scale-x-100 opacity-0 transition-[transform,opacity] duration-200 ease-[var(--ease-out)] motion-reduce:transition-none",
      )}
    />
  )
}
