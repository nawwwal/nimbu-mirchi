import { useState } from "react"
import { Link, createFileRoute, useRouter } from "@tanstack/react-router"
import { ArrowClockwiseIcon, ArrowLeftIcon, CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react"
import { listVisitors, visitorSteps } from "@/server/fns/visits"
import { Container } from "@/components/ui/container"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { cn } from "@/components/ui/cn"

interface Search {
  key?: string
  visitor?: string
  everyone?: boolean
}

export const Route = createFileRoute("/visits")({
  validateSearch: (s: Record<string, unknown>): Search => ({
    key: typeof s.key === "string" && s.key ? s.key.slice(0, 200) : undefined,
    visitor: typeof s.visitor === "string" && /^[0-9a-f]{12}$/.test(s.visitor) ? s.visitor : undefined,
    everyone: s.everyone === true || s.everyone === "true" ? true : undefined,
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps }) => {
    try {
      if (deps.visitor) return { kind: "visitor" as const, ...(await visitorSteps({ data: { key: deps.key, visitor: deps.visitor } })) }
      return { kind: "list" as const, visitors: await listVisitors({ data: { key: deps.key, everyone: deps.everyone } }) }
    } catch (e) {
      const forbidden = e instanceof Error && /isn't available/.test(e.message)
      return { kind: forbidden ? ("locked" as const) : ("failed" as const), message: e instanceof Error ? e.message : "Something went wrong." }
    }
  },
  head: () => ({ meta: [{ title: "Visits · Nimbu Mirchi" }, { name: "robots", content: "noindex, nofollow" }] }),
  component: VisitsPage,
})

const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", second: "2-digit" })
const at = (t: number) => time.format(t)

const CHANNEL: Record<string, string> = {
  web: "Website",
  action: "Website action",
  markdown: "Markdown",
  discovery: "Discovery",
  api: "REST API",
  mcp: "MCP",
  "mcp-public": "Public MCP",
  oauth: "OAuth",
}

function span(from: number, to: number) {
  const s = Math.round((to - from) / 1000)
  if (s < 60) return `${s}s`
  const m = Math.round(s / 60)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}

function VisitsPage() {
  const data = Route.useLoaderData()
  const search = Route.useSearch()
  const router = useRouter()
  const [refreshing, setRefreshing] = useState(false)

  async function refresh() {
    setRefreshing(true)
    await router.invalidate().finally(() => setRefreshing(false))
  }

  if (data.kind === "locked")
    return (
      <Container className="py-24">
        <h1 className="font-display text-4xl">This page isn&rsquo;t available</h1>
        <p className="mt-3 max-w-md text-ink-2">The visit log needs the key in the link. Ask whoever runs the shop for the full link.</p>
      </Container>
    )

  if (data.kind === "failed")
    return (
      <Container className="py-24">
        <h1 className="font-display text-4xl">Couldn&rsquo;t load visits</h1>
        <p className="mt-3 max-w-md text-ink-2">{data.message}</p>
        <Button className="mt-6" onClick={refresh} disabled={refreshing}>
          {refreshing ? "Trying again…" : "Try again"}
        </Button>
      </Container>
    )

  const toolbar = (
    <Button variant="secondary" size="sm" onClick={refresh} disabled={refreshing}>
      <ArrowClockwiseIcon size={14} className={cn(refreshing && "animate-spin")} /> Refresh
    </Button>
  )

  if (data.kind === "visitor") {
    const timeline = [
      ...data.steps.map((s) => ({ t: s.createdAt, kind: "step" as const, s })),
      ...data.actions.map((a) => ({ t: a.createdAt, kind: "action" as const, a })),
    ].sort((x, y) => x.t - y.t)
    const first = data.steps[0]
    return (
      <Container className="py-12">
        <Link to="/visits" search={{ key: search.key, everyone: search.everyone }} className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
          <ArrowLeftIcon size={14} /> All visitors
        </Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl">{first?.agentLabel ?? (first?.isAgent ? "Unnamed agent" : "Browser visitor")}</h1>
            <p className="mt-2 text-sm text-ink-2">
              Visitor {search.visitor} · {data.steps.length} requests{first ? ` · ${first.country ?? "unknown country"}` : ""}
            </p>
            {first?.userAgent && <p className="mt-1 max-w-2xl truncate font-mono text-xs text-ink-3">{first.userAgent}</p>}
          </div>
          {toolbar}
        </div>
        {timeline.length === 0 ? (
          <p className="mt-10 text-ink-2">Nothing logged for this visitor in the last 30 days.</p>
        ) : (
          <ol className="mt-8 divide-y divide-line border-y border-line">
            {timeline.map((row) =>
              row.kind === "step" ? (
                <li key={`s${row.s.seq}`} className="grid grid-cols-[7.5rem_7rem_1fr_auto] items-baseline gap-3 py-2.5 text-sm">
                  <span className="text-ink-3 tabular-nums">{at(row.t)}</span>
                  <span className="text-ink-2">{CHANNEL[row.s.channel] ?? row.s.channel}</span>
                  <span className="min-w-0">
                    <span className="font-mono text-xs">
                      {row.s.method} {row.s.path}
                    </span>
                    {row.s.detail && <span className="mt-0.5 block truncate font-mono text-xs text-ink-3">{row.s.detail}</span>}
                  </span>
                  <span className={cn("tabular-nums text-xs", row.s.status >= 400 ? "text-clay-dark" : "text-ink-3")}>
                    {row.s.status} · {row.s.durationMs ?? "?"} ms
                  </span>
                </li>
              ) : (
                <li key={`a${row.a.seq}`} className="grid grid-cols-[7.5rem_7rem_1fr_auto] items-baseline gap-3 bg-paper-2 py-2.5 text-sm">
                  <span className="text-ink-3 tabular-nums">{at(row.t)}</span>
                  <span className="font-medium">Shop action</span>
                  <span className="min-w-0">
                    {row.a.summary}
                    {row.a.errorMessage && <span className="mt-0.5 block text-xs text-clay-dark">{row.a.errorMessage}</span>}
                  </span>
                  {row.a.outcome === "ok" ? <Badge tone="moss">ok</Badge> : <Badge tone="clay">failed</Badge>}
                </li>
              ),
            )}
          </ol>
        )}
      </Container>
    )
  }

  const visitors = data.visitors ?? []
  return (
    <Container className="py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl">Who&rsquo;s been shopping</h1>
          <p className="mt-2 max-w-xl text-ink-2">
            Every visit in the last 7 days, grouped by visitor. Agents that never sign in show up here too. Open one to see each step and whether checkout worked.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/visits"
            search={{ key: search.key, everyone: search.everyone ? undefined : true }}
            className="text-sm text-ink-2 underline underline-offset-4 hover:text-ink"
          >
            {search.everyone ? "Agents only" : "Include people in browsers"}
          </Link>
          {toolbar}
        </div>
      </div>
      {visitors.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-dashed border-line p-10 text-center">
          <p className="font-display text-2xl">No {search.everyone ? "visits" : "agent visits"} yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-2">
            Point an agent at <span className="font-mono">/llms.txt</span> or the public MCP at <span className="font-mono">/mcp/public</span>, then refresh.
          </p>
        </div>
      ) : (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {visitors.map((v) => (
            <li key={v.visitor}>
              <Link
                to="/visits"
                search={{ key: search.key, everyone: search.everyone, visitor: v.visitor }}
                className="grid grid-cols-1 gap-2 py-4 hover:bg-paper-2 sm:grid-cols-[1fr_auto] sm:items-center sm:px-2"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{v.agent ?? (v.isAgent ? "Unnamed agent" : "Browser visitor")}</span>
                    {(v.channels ?? "").split(",").filter(Boolean).map((c) => (
                      <Badge key={c}>{CHANNEL[c] ?? c}</Badge>
                    ))}
                    {v.checkout &&
                      (v.checkout.ok ? (
                        <Badge tone="moss">
                          <CheckCircleIcon size={12} className="mr-1" /> Checked out
                        </Badge>
                      ) : (
                        <Badge tone="clay">
                          <WarningCircleIcon size={12} className="mr-1" /> Checkout failed
                        </Badge>
                      ))}
                  </div>
                  <p className="mt-1 truncate font-mono text-xs text-ink-3">{v.userAgent ?? "no user agent"}</p>
                </div>
                <div className="text-sm text-ink-2 tabular-nums sm:text-right">
                  {v.steps} requests{v.errors ? `, ${v.errors} failed` : ""} over {span(v.first, v.last)}
                  <span className="block text-xs text-ink-3">last seen {at(v.last)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Container>
  )
}
