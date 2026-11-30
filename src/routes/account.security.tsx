import { useState, type FormEvent } from "react"
import { createFileRoute } from "@tanstack/react-router"
import { DesktopIcon } from "@phosphor-icons/react"
import { beginTwoFactorSetup, changePassword, confirmTwoFactor, disableTwoFactor, listSessions, revokeSession } from "@/server/fns/auth"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog } from "@/components/ui/dialog"
import { Input } from "@/components/ui/field"
import { useToast } from "@/components/ui/toast"
import { useViewer } from "@/components/layout/viewer"
import { PasswordInput } from "@/components/commerce/auth-shell"
import { FieldError, FormError } from "@/components/commerce/panel"
import { errMsg, formatDateTime } from "@/components/commerce/format"
import { AccountHeading, CopyButton, SubHeading } from "@/components/account/parts"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/account/security")({
  loader: () => listSessions(),
  head: () => pageHead({ title: "Security", description: "Change your password, set up two-step verification and review where you're signed in." }),
  component: Security,
})

function describeAgent(ua: string | null) {
  if (!ua) return "Unknown device"
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : /curl|node|python|axios|fetch/i.test(ua) ? "Command line" : "Browser"
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X|Macintosh/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : ""
  return os ? `${browser} on ${os}` : browser
}

function Security() {
  const initial = Route.useLoaderData()
  const [sessions, setSessions] = useState(initial)
  const toast = useToast()
  return (
    <div className="space-y-12">
      <AccountHeading title="Security" intro="Keep your account and wallet safe." />
      <PasswordSection />
      <TwoFactorSection />
      <section>
        <SubHeading title="Where you're signed in" intro="Sign out of any device you don't recognise." />
        <ul className="divide-y divide-line border-y border-line">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center gap-4 py-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-paper-2 text-ink-2"><DesktopIcon size={22} /></span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-[0.9375rem] font-medium">
                  {describeAgent(s.userAgent)}
                  {s.current ? <Badge tone="moss">This device</Badge> : null}
                </p>
                <p suppressHydrationWarning className="text-sm text-ink-2">Last active {formatDateTime(s.lastSeenAt)}{s.ip ? ` · ${s.ip}` : ""}</p>
              </div>
              {!s.current ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await revokeSession({ data: { id: s.id } })
                      setSessions(await listSessions())
                      toast("Signed out of that device.")
                    } catch (e) {
                      toast(errMsg(e), "error")
                    }
                  }}
                >
                  Sign out
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function PasswordSection() {
  const toast = useToast()
  const [current, setCurrent] = useState("")
  const [next, setNext] = useState("")
  const [confirm, setConfirm] = useState("")
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({})
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const errs: typeof errors = {}
    if (!current) errs.current = "Enter your current password."
    if (next.length < 8) errs.next = "Your new password must be at least 8 characters."
    if (confirm !== next) errs.confirm = "The passwords don't match."
    setErrors(errs)
    setError(undefined)
    if (Object.keys(errs).length) return
    setPending(true)
    try {
      await changePassword({ data: { currentPassword: current, newPassword: next } })
      setCurrent("")
      setNext("")
      setConfirm("")
      toast("Password updated. Other devices have been signed out.")
    } catch (err) {
      setError(errMsg(err))
    }
    setPending(false)
  }

  return (
    <section className="rounded-3xl bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
      <SubHeading title="Password" intro="Changing it signs you out everywhere else." />
      <form onSubmit={onSubmit} noValidate className="max-w-sm space-y-4">
        <FormError>{error}</FormError>
        <div>
          <label htmlFor="cur" className="mb-1.5 block text-sm font-medium">Current password</label>
          <PasswordInput id="cur" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} aria-invalid={!!errors.current} />
          <FieldError>{errors.current}</FieldError>
        </div>
        <div>
          <label htmlFor="new" className="mb-1.5 block text-sm font-medium">New password</label>
          <PasswordInput id="new" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-invalid={!!errors.next} />
          <FieldError>{errors.next}</FieldError>
        </div>
        <div>
          <label htmlFor="conf" className="mb-1.5 block text-sm font-medium">Confirm new password</label>
          <PasswordInput id="conf" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={!!errors.confirm} />
          <FieldError>{errors.confirm}</FieldError>
        </div>
        <Button type="submit" disabled={pending}>{pending ? "Updating…" : "Update password"}</Button>
      </form>
    </section>
  )
}

function TwoFactorSection() {
  const { user, refresh } = useViewer()
  const toast = useToast()
  const enabled = !!user?.totpEnabled
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string } | null>(null)
  const [code, setCode] = useState("")
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)
  const [disableOpen, setDisableOpen] = useState(false)
  const [password, setPassword] = useState("")

  async function start() {
    setPending(true)
    setError(undefined)
    try {
      const res = await beginTwoFactorSetup()
      setSetup({ secret: res.secret, qrDataUrl: res.qrDataUrl })
    } catch (e) {
      setError(errMsg(e))
    }
    setPending(false)
  }

  async function confirm(e: FormEvent) {
    e.preventDefault()
    setPending(true)
    setError(undefined)
    try {
      await confirmTwoFactor({ data: { code: code.trim() } })
      setSetup(null)
      setCode("")
      await refresh()
      toast("Two-step verification is on.")
    } catch (err) {
      setError(errMsg(err))
    }
    setPending(false)
  }

  async function disable(e: FormEvent) {
    e.preventDefault()
    setPending(true)
    setError(undefined)
    try {
      await disableTwoFactor({ data: { password } })
      setDisableOpen(false)
      setPassword("")
      await refresh()
      toast("Two-step verification is off.")
    } catch (err) {
      setError(errMsg(err))
    }
    setPending(false)
  }

  return (
    <section className="rounded-3xl bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
      <SubHeading
        title="Two-step verification"
        intro="Ask for a code from an authenticator app each time you sign in."
        action={enabled ? <Badge tone="moss">On</Badge> : <Badge>Off</Badge>}
      />
      {enabled ? (
        <Button variant="secondary" onClick={() => { setError(undefined); setDisableOpen(true) }}>Turn off</Button>
      ) : setup ? (
        <form onSubmit={confirm} className="grid gap-6 sm:grid-cols-[11rem_1fr]">
          <img src={setup.qrDataUrl} alt="QR code to add Nimbu Mirchi to your authenticator app" className="size-44 rounded-2xl bg-white p-2 shadow-[inset_0_0_0_1px_var(--color-line)]" />
          <div className="space-y-4">
            <p className="text-[0.9375rem] text-ink-2">Scan the code with an authenticator app, or enter this key by hand, then type the 6-digit code it shows.</p>
            <div className="flex items-center gap-2">
              <code data-testid="totp-secret" className="min-w-0 flex-1 truncate rounded-xl bg-paper-2 px-3.5 py-2.5 text-sm tracking-wider">{setup.secret}</code>
              <CopyButton value={setup.secret} />
            </div>
            <FormError>{error}</FormError>
            <div className="flex gap-3">
              <Input inputMode="numeric" autoComplete="one-time-code" placeholder="123456" maxLength={10} value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))} className="max-w-40 tabular-nums" aria-label="6-digit code" />
              <Button type="submit" disabled={pending || code.length < 6}>{pending ? "Checking…" : "Turn on"}</Button>
              <Button variant="ghost" onClick={() => { setSetup(null); setCode(""); setError(undefined) }}>Cancel</Button>
            </div>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          <FormError>{error}</FormError>
          <Button disabled={pending} onClick={start}>{pending ? "Starting…" : "Set up two-step verification"}</Button>
        </div>
      )}

      <Dialog open={disableOpen} onClose={() => setDisableOpen(false)} title="Turn off two-step verification?" description="Enter your password to confirm. Your account will only be protected by your password.">
        <form onSubmit={disable} className="space-y-4">
          <FormError>{error}</FormError>
          <PasswordInput autoFocus autoComplete="current-password" aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setDisableOpen(false)}>Keep it on</Button>
            <Button type="submit" variant="accent" disabled={pending || !password}>{pending ? "Turning off…" : "Turn off"}</Button>
          </div>
        </form>
      </Dialog>
    </section>
  )
}
