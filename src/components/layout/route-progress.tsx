import { useRouterState } from "@tanstack/react-router"

export function RouteProgress() {
  const pending = useRouterState({ select: (s) => s.status === "pending" })
  if (!pending) return null
  return <div aria-hidden className="route-progress pointer-events-none fixed inset-x-0 top-0 z-[70] h-0.5 bg-clay" />
}
