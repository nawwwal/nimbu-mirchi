import { useState } from "react"
import { createFileRoute } from "@tanstack/react-router"
import { Link } from "@tanstack/react-router"
import { createServerFn } from "@tanstack/react-start"
import { getRequest } from "@tanstack/react-start/server"
import { ArrowSquareOutIcon, KeyIcon, PulseIcon } from "@phosphor-icons/react"
import { createApiKey, listApiKeys, revokeApiKey } from "@/server/fns/auth"
import { disconnectAgent, listAgents, setAgentLimits } from "@/server/fns/account"
import { formatPrice } from "@/data/catalog"
import { Button, buttonClass } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog } from "@/components/ui/dialog"
import { Input } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { useToast } from "@/components/ui/toast"
import { FormError } from "@/components/commerce/panel"
import { errMsg, formatDate, formatDateTime } from "@/components/commerce/format"
import { AgentMark } from "@/components/account/agent-logo"
import { identifyAgent } from "@/server/shop/agent-identity"
import { AccountHeading, CopyButton, Empty, MoneyInput, SubHeading, paiseToRupees, rupeesToPaise } from "@/components/account/parts"
import { pageHead } from "@/components/seo"

const getOrigin = createServerFn().handler(() => {
  try {
    return new URL(getRequest().url).origin
  } catch {
    return ""
  }
})

export const Route = createFileRoute("/account/agents")({
  loader: async () => {
    const [agents, keys, origin] = await Promise.all([listAgents(), listApiKeys(), getOrigin()])
    return { agents, keys, origin }
  },
  head: () => pageHead({ title: "Agents & API", description: "Connect AI assistants and apps to your account and set their spending limits." }),
  component: Agents,
})

type Agent = Awaited<ReturnType<typeof listAgents>>[number]

function Agents() {
  const data = Route.useLoaderData()
  const toast = useToast()
  const [agents, setAgents] = useState(data.agents)
  const [keys, setKeys] = useState(data.keys)
  const [origin] = useState(() => data.origin || (typeof window !== "undefined" ? window.location.origin : ""))
  const [keyOpen, setKeyOpen] = useState(false)
  const [keyName, setKeyName] = useState("")
  const [keyError, setKeyError] = useState<string>()
  const [keyPending, setKeyPending] = useState(false)
  const [created, setCreated] = useState<{ name: string; key: string } | null>(null)

  async function reload() {
    const [a, k] = await Promise.all([listAgents(), listApiKeys()])
    setAgents(a)
    setKeys(k)
  }

  async function makeKey() {
    if (!keyName.trim()) {
      setKeyError("Give the key a name so you can recognise it later.")
      return
    }
    setKeyPending(true)
    setKeyError(undefined)
    try {
      const res = await createApiKey({ data: { name: keyName.trim() } })
      setCreated({ name: res.name, key: res.key })
      setKeyOpen(false)
      setKeyName("")
      await reload()
    } catch (e) {
      setKeyError(errMsg(e))
    }
    setKeyPending(false)
  }

  const mcp = `${origin}/mcp`

  return (
    <div className="space-y-12">
      <AccountHeading title="Agents & API" intro="Let an AI assistant do your shopping, with a spending limit you control." />

      <section className="rounded-3xl bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
        <h3 className="font-display text-2xl">How agents can shop for you</h3>
        <ol className="mt-4 grid gap-5 text-[0.9375rem] leading-relaxed text-ink-2 sm:grid-cols-3">
          <li>
            <span className="mb-1 block font-medium text-ink">1. Connect</span>
            Add the shop to an assistant that supports MCP, or give an app an API key. You approve every connection here.
          </li>
          <li>
            <span className="mb-1 block font-medium text-ink">2. Fund your wallet</span>
            Agents pay from your wallet, never your card. They can&rsquo;t add funds, so the balance is the most they can ever spend.
          </li>
          <li>
            <span className="mb-1 block font-medium text-ink">3. Set limits</span>
            Cap what each agent can spend per order and per month, pause it, or disconnect it at any time.
          </li>
        </ol>
        <dl className="mt-6 grid gap-4 border-t border-line pt-6 sm:grid-cols-2">
          <div>
            <dt className="mb-1.5 text-sm font-medium">MCP server address</dt>
            <dd className="flex items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded-xl bg-paper-2 px-3.5 py-2.5 text-sm">{mcp}</code>
              <CopyButton value={mcp} />
            </dd>
          </div>
          <div>
            <dt className="mb-1.5 text-sm font-medium">REST API reference</dt>
            <dd>
              <a href="/openapi.json" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-paper-2 px-4 text-sm font-medium transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-paper-3 active:scale-[0.96]">
                /openapi.json <ArrowSquareOutIcon size={14} />
              </a>
            </dd>
          </div>
        </dl>
      </section>

      <section>
        <SubHeading title="Connected agents" intro="Assistants and apps that can act on your account." />
        {agents.length ? (
          <ul className="space-y-4">
            {agents.map((a) => (
              <AgentCard
                key={a.id}
                agent={a}
                onChange={(next) => setAgents((list) => list.map((x) => (x.id === next.id ? { ...x, ...next } : x)))}
                onDisconnect={async () => {
                  try {
                    await disconnectAgent({ data: { id: a.id } })
                    await reload()
                    toast(`${a.name} was disconnected.`)
                  } catch (e) {
                    toast(errMsg(e), "error")
                  }
                }}
              />
            ))}
          </ul>
        ) : (
          <Empty title="No agents connected" body="When you connect an assistant, or create an API key below, it will be listed here with its spending limits." />
        )}
      </section>

      <section>
        <SubHeading
          title="API keys"
          intro="Keys let your own scripts and apps use the REST API. Treat them like passwords."
          action={<Button size="sm" onClick={() => { setKeyError(undefined); setKeyOpen(true) }}><KeyIcon size={16} /> Create key</Button>}
        />
        {keys.length ? (
          <ul className="divide-y divide-line border-y border-line">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
                <AgentMark appId={appOf({ name: k.name, kind: "api_key", app: agents.find((a) => a.clientId === k.id)?.app ?? null })} name={k.name} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] font-medium">
                    {k.name}
                    {k.revokedAt ? <Badge>Revoked</Badge> : null}
                  </p>
                  <p suppressHydrationWarning className="text-sm text-ink-2">
                    <code className="tabular-nums">{k.prefix}…</code> · Created {formatDate(k.createdAt)} · {k.lastUsedAt ? `Last used ${formatDate(k.lastUsedAt)}` : "Never used"}
                  </p>
                </div>
                <span className="text-xs text-ink-3">{k.scopes.join(", ")}</span>
                <Link to="/account/activity" search={{ agent: k.id }} className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm text-ink-2 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-paper-2 hover:text-ink active:scale-[0.96]">
                  <PulseIcon size={15} /> Activity
                </Link>
                {!k.revokedAt ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      try {
                        await revokeApiKey({ data: { id: k.id } })
                        await reload()
                        toast("Key revoked.")
                      } catch (e) {
                        toast(errMsg(e), "error")
                      }
                    }}
                  >
                    Revoke
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[0.9375rem] text-ink-2">You haven&rsquo;t created any keys yet.</p>
        )}
      </section>

      <Dialog open={keyOpen} onClose={() => setKeyOpen(false)} title="Create an API key" description="Name it after the app or agent that will use it.">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void makeKey()
          }}
        >
          <FormError>{keyError}</FormError>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">Key name</span>
            <Input autoFocus value={keyName} maxLength={80} placeholder="Shopping assistant" onChange={(e) => setKeyName(e.target.value)} />
          </label>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setKeyOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={keyPending}>{keyPending ? "Creating…" : "Create key"}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={!!created} onClose={() => setCreated(null)} title="Copy your new key" description="This is the only time the full key is shown. Store it somewhere safe.">
        {created ? (
          <div className="space-y-4">
            <p className="text-sm text-ink-2">Key for <strong className="font-semibold text-ink">{created.name}</strong></p>
            <code data-testid="new-api-key" className="block rounded-xl bg-paper-2 px-4 py-3 text-sm break-all select-all">{created.key}</code>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <CopyButton value={created.key} label="Copy key" className="justify-center" />
              <Button onClick={() => setCreated(null)}>I&rsquo;ve saved it</Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  )
}

/** The product behind an agent or key: what it was last seen as, else what its name says. */
function appOf(agent: Pick<Agent, "name" | "kind" | "app">) {
  if (agent.app) return agent.app.id
  const guess = identifyAgent({ headers: {}, oauthClientName: agent.kind === "oauth" ? agent.name : null, fallbackName: agent.name })
  return guess.confidence === "guessed" ? null : guess.id
}

function AgentCard({ agent, onChange, onDisconnect }: { agent: Agent; onChange: (a: Omit<Agent, "app">) => void; onDisconnect: () => void | Promise<void> }) {
  const toast = useToast()
  const [perOrder, setPerOrder] = useState(paiseToRupees(agent.perOrderLimit))
  const [monthly, setMonthly] = useState(paiseToRupees(agent.monthlyLimit))
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const dirty = perOrder !== paiseToRupees(agent.perOrderLimit) || monthly !== paiseToRupees(agent.monthlyLimit)

  async function save(limits: { perOrderLimit?: number | null; monthlyLimit?: number | null; enabled?: boolean }, message: string) {
    setPending(true)
    setError(undefined)
    try {
      const next = await setAgentLimits({ data: { id: agent.id, limits } })
      onChange(next)
      toast(message)
    } catch (e) {
      setError(errMsg(e))
    }
    setPending(false)
  }

  function saveLimits() {
    const p = rupeesToPaise(perOrder)
    const m = rupeesToPaise(monthly)
    if (Number.isNaN(p) || Number.isNaN(m)) {
      setError("Enter limits as dollar amounts, for example 50 or 120.50.")
      return
    }
    void save({ perOrderLimit: p, monthlyLimit: m }, "Spending limits saved.")
  }

  const monthlyUsed = agent.monthlyLimit ? Math.min(100, Math.round((agent.spentThisMonth / agent.monthlyLimit) * 100)) : null

  return (
    <li className="rounded-3xl bg-card p-6 shadow-[var(--shadow-card)]">
      <div className="flex items-start gap-4">
        <AgentMark appId={appOf(agent)} name={agent.name} size={44} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {agent.name}
            <Badge tone={agent.enabled ? "moss" : "neutral"}>{agent.enabled ? "Active" : "Paused"}</Badge>
          </p>
          <p suppressHydrationWarning className="text-sm text-ink-2">
            {agent.kind === "oauth" ? "Connected assistant" : "API key"} · Connected {formatDate(agent.connectedAt)} ·{" "}
            {agent.lastUsedAt ? `Last active ${formatDateTime(agent.lastUsedAt)}` : "Not used yet"}
          </p>
        </div>
        <Switch checked={agent.enabled} label={`Allow ${agent.name} to shop`} disabled={pending} onChange={(v) => save({ enabled: v }, v ? `${agent.name} can shop again.` : `${agent.name} is paused.`)} />
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Limit per order</span>
          <MoneyInput value={perOrder} onChange={setPerOrder} placeholder="No limit" />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Limit per month</span>
          <MoneyInput value={monthly} onChange={setMonthly} placeholder="No limit" />
        </label>
      </div>
      <div className="mt-4">
        <p className="flex items-center justify-between text-sm text-ink-2">
          <span>Spent this month</span>
          <span className="tabular-nums text-ink">{formatPrice(agent.spentThisMonth)}{agent.monthlyLimit ? ` of ${formatPrice(agent.monthlyLimit)}` : ""}</span>
        </p>
        {monthlyUsed != null ? (
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-paper-3">
            <div className="h-full rounded-full bg-clay transition-[width] duration-300 ease-[var(--ease-out)]" style={{ width: `${monthlyUsed}%` }} />
          </div>
        ) : null}
      </div>
      {error ? <div className="mt-4"><FormError>{error}</FormError></div> : null}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-3">Leave a limit blank for no limit.</p>
        <div className="flex gap-2">
          <Link to="/account/activity" search={{ agent: agent.clientId }} className={buttonClass({ size: "sm", variant: "ghost" })}>
            <PulseIcon size={16} /> View activity
          </Link>
          <Button size="sm" variant="ghost" onClick={onDisconnect}>Disconnect</Button>
          <Button size="sm" disabled={!dirty || pending} onClick={saveLimits}>Save limits</Button>
        </div>
      </div>
    </li>
  )
}
