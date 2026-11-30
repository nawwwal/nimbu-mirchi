import { useState, type FormEvent } from "react"
import { Link, createFileRoute, redirect } from "@tanstack/react-router"
import { signIn } from "@/server/fns/auth"
import { AuthShell, PasswordInput, useAfterAuth } from "@/components/commerce/auth-shell"
import { FieldError, FormError } from "@/components/commerce/panel"
import { errMsg, safeRedirect } from "@/components/commerce/format"
import { Input } from "@/components/ui/field"
import { Button } from "@/components/ui/button"
import { useViewer } from "@/components/layout/viewer"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/signin/")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({ redirect: safeRedirect(s.redirect) }),
  beforeLoad: ({ context, search }) => {
    if (context.viewer.user && !search.redirect) throw redirect({ to: "/account" })
  },
  head: () => pageHead({ title: "Sign in", description: "Sign in to your Nimbu Mirchi account to see your orders, wallet and saved details." }),
  component: SignIn,
})

function SignIn() {
  const { redirect: target } = Route.useSearch()
  const after = useAfterAuth()
  const { refresh } = useViewer()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "Enter the email address you signed up with."
    if (!password) next.password = "Enter your password."
    setErrors(next)
    setFormError(undefined)
    if (Object.keys(next).length) return
    setPending(true)
    try {
      const res = await signIn({ data: { email: email.trim(), password } })
      if (res.status === "two_factor_required") {
        after(`/signin/2fa${target ? `?redirect=${encodeURIComponent(target)}` : ""}`)
        return
      }
      await refresh()
      after(target)
    } catch (err) {
      setFormError(errMsg(err, "We couldn't sign you in. Check your details and try again."))
      setPending(false)
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      intro="Sign in to see your orders, wallet and saved details."
      footer={
        <>
          New to Nimbu Mirchi?{" "}
          <Link to="/signup" search={{ redirect: target }} className="font-medium text-ink underline underline-offset-4">Create an account</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <FormError>{formError}</FormError>
        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium">Email</label>
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} />
          <FieldError>{errors.email}</FieldError>
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
          <PasswordInput id="password" name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} />
          <FieldError>{errors.password}</FieldError>
        </div>
        <Button type="submit" size="lg" full disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
      </form>
    </AuthShell>
  )
}
