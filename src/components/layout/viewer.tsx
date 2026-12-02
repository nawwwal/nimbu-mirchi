import { createContext, use, useMemo, useSyncExternalStore, type ReactNode } from "react"
import { getViewer } from "@/server/fns/auth"

export interface ViewerUser {
  id: string
  name: string
  firstName: string
  email: string
  totpEnabled: boolean
  createdAt: string
}

export interface ViewerState {
  user: ViewerUser | null
  cartCount: number
}

export interface Viewer extends ViewerState {
  /** Re-reads the signed-in user and cart count from the server. */
  refresh(): Promise<void>
  /** Optimistically bump the header count while a refresh is in flight. */
  adjustCart(delta: number): void
  setCartCount(n: number): void
}

const inBrowser = typeof window !== "undefined"
let current: ViewerState | null = null
let checkedAt = 0
let localEdits = 0
const listeners = new Set<() => void>()

function publish(next: ViewerState) {
  current = next
  for (const listener of listeners) listener()
}

async function fetchViewer(): Promise<ViewerState> {
  const v = await getViewer()
  checkedAt = Date.now()
  return { user: v.user, cartCount: v.cartCount }
}

/** On the server, read per request. In the browser, navigation uses the kept copy and rechecks it in the background once it is 30s old. */
export async function loadViewer(): Promise<ViewerState> {
  if (!inBrowser) return fetchViewer()
  if (current) {
    if (Date.now() - checkedAt > 30_000) void refresh()
    return current
  }
  const fresh = await fetchViewer()
  publish(fresh)
  return fresh
}

export function forgetUser() {
  localEdits++
  if (current) publish({ ...current, user: null })
}

async function refresh() {
  const startedAt = localEdits
  try {
    const fresh = await fetchViewer()
    if (localEdits === startedAt) publish(fresh)
  } catch {
    /* keep what we have */
  }
}

function adjustCart(delta: number) {
  localEdits++
  if (current) publish({ ...current, cartCount: Math.max(0, current.cartCount + delta) })
}

function setCartCount(n: number) {
  localEdits++
  if (current) publish({ ...current, cartCount: Math.max(0, n) })
}

const onFocus = () => void refresh()

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("focus", onFocus)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener("focus", onFocus)
  }
}

const ViewerContext = createContext<Viewer>({ user: null, cartCount: 0, refresh, adjustCart, setCartCount })

export function ViewerProvider({ initial, children }: { initial: ViewerState; children: ReactNode }) {
  if (inBrowser && !current) current = initial
  const state = useSyncExternalStore(subscribe, () => current ?? initial, () => initial)
  const value = useMemo(() => ({ ...state, refresh, adjustCart, setCartCount }), [state])
  return <ViewerContext value={value}>{children}</ViewerContext>
}

export function useViewer(): Viewer {
  return use(ViewerContext)
}
