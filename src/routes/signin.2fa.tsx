import { useState, type FormEvent } from "react"
import { Link, createFileRoute } from "@tanstack/react-router"
import { verifyTwoFactor } from "@/server/fns/auth"
import { AuthShell, useAfterAuth } from "@/components/commerce/auth-shell"
import { FieldError, FormError } from "@/components/commerce/panel"
import { errMsg, safeRedirect } from "@/components/commerce/format"
import { Input } from "@/components/ui/field"
import { Button } from "@/components/ui/button"
import { useViewer } from "@/components/layout/viewer"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/signin/2fa")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({ redirect: safeRedirect(s.redirect) }),
  head: () => pageHead({ title: "Two-step verification", description: "Enter the code from your authenticator app to finish signing in." }),
  component: TwoFactor,
})

function TwoFactor() {
  const { redirect: target } = Route.useSearch()
  const after = useAfterAuth()
  const { refresh } = useViewer()
  const [code, setCode] = useState("")
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (code.length < 6) {
      setError("Enter the 6-digit code from your authenticator app.")
      return
    }
    setError(undefined)
    setPending(true)
    try {
      await verifyTwoFactor({ data: { code } })
      await refresh()
      after(target)
    } catch (err) {
      setError(errMsg(err, "That code didn't work. Try again."))
      setPending(false)
    }
  }

  return (
    <AuthShell
      title="Two-step verification"
      intro="Open your authenticator app and enter the 6-digit code for Nimbu Mirchi"
      footer={<Link to="/signin" search={{ redirect: target }} className="font-medium text-ink underline underline-offset-4">Back to sign in</Link>}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <FormError>{error}</FormError>
        <div>
          <label htmlFor="code" className="mb-1.5 block text-sm font-medium">Verification code</label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={10}
            placeholder="123456"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))}
            className="text-center text-xl tracking-[0.3em] tabular-nums"
            aria-invalid={!!error}
          />
          <FieldError />
        </div>
        <Button type="submit" size="lg" full disabled={pending}>{pending ? "Verifying…" : "Verify and sign in"}</Button>
      </form>
    </AuthShell>
  )
}
