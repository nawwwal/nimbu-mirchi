/** Small helpers shared by the commerce screens. */

/** Turn a thrown server-function error into a sentence a customer can read. */
export function errMsg(e: unknown, fallback = "Something went wrong. Please try again."): string {
  const raw = e instanceof Error ? e.message : typeof e === "string" ? e : ""
  if (!raw) return fallback
  // Zod failures arrive as a JSON array of issues.
  if (raw.trim().startsWith("[")) {
    try {
      const issues = JSON.parse(raw) as Array<{ message?: string }>
      const first = issues.find((i) => i?.message)?.message
      if (first) return first
    } catch {
      /* fall through */
    }
    return fallback
  }
  return raw
}

/** Only same-origin relative paths are allowed as post-sign-in destinations. */
export function safeRedirect(value: unknown): string | undefined {
  if (typeof value !== "string" || !value) return undefined
  if (value.length > 2048) return undefined
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return undefined
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return undefined
  return value
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) {
  return new Date(iso).toLocaleDateString("en-IN", opts)
}
export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}

export function optionsLabel(options: Record<string, string>) {
  return Object.values(options).filter(Boolean).join(" / ")
}
