import { useState, type FormEvent } from "react"
import { Link, createFileRoute, redirect } from "@tanstack/react-router"
import { signUp } from "@/server/fns/auth"
import { AuthShell, PasswordInput, useAfterAuth } from "@/components/commerce/auth-shell"
import { FieldError, FormError } from "@/components/commerce/panel"
import { errMsg, safeRedirect } from "@/components/commerce/format"
import { Input } from "@/components/ui/field"
import { Button } from "@/components/ui/button"
import { useViewer } from "@/components/layout/viewer"
import { useToast } from "@/components/ui/toast"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/signup")({
  validateSearch: (s: Record<string, unknown>): { redirect?: string } => ({ redirect: safeRedirect(s.redirect) }),
  beforeLoad: ({ context, search }) => {
    if (context.viewer.user && !search.redirect) throw redirect({ to: "/account" })
  },
  head: () => pageHead({ title: "Create an account", description: "Create a Nimbu Mirchi account for faster checkout, order tracking and a store wallet." }),
  component: SignUp,
})

function SignUp() {
  const { redirect: target } = Route.useSearch()
  const after = useAfterAuth()
  const { refresh } = useViewer()
  const toast = useToast()
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string>()
  const [pending, setPending] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (!name.trim()) next.name = "Enter your name."
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "Enter a valid email address."
    if (password.length < 8) next.password = "Your password must be at least 8 characters."
    setErrors(next)
    setFormError(undefined)
    if (Object.keys(next).length) return
    setPending(true)
    try {
      const { user } = await signUp({ data: { name: name.trim(), email: email.trim(), password } })
      await refresh()
      toast(`Welcome to Nimbu Mirchi, ${user.firstName}.`)
      after(target)
    } catch (err) {
      setFormError(errMsg(err, "We couldn't create your account. Please try again."))
      setPending(false)
    }
  }

  return (
    <AuthShell
      title="Create your account"
      intro="Checkout faster, follow your orders and keep a wallet for quick payments."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/signin" search={{ redirect: target }} className="font-medium text-ink underline underline-offset-4">Sign in</Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <FormError>{formError}</FormError>
        <div>
          <label htmlFor="name" className="mb-1.5 block text-sm font-medium">Full name</label>
          <Input id="name" name="name" autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.name} />
          <FieldError>{errors.name}</FieldError>
        </div>
        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium">Email</label>
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} />
          <FieldError>{errors.email}</FieldError>
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
          <PasswordInput id="password" name="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} />
          <span className="mt-1.5 block text-xs text-ink-3">At least 8 characters.</span>
          <FieldError>{errors.password}</FieldError>
        </div>
        <Button type="submit" size="lg" full disabled={pending}>{pending ? "Creating account…" : "Create account"}</Button>
        <p className="text-center text-xs text-ink-3">
          By creating an account you agree to our <Link to="/terms" className="underline underline-offset-2">Terms</Link> and <Link to="/privacy" className="underline underline-offset-2">Privacy policy</Link>.
        </p>
      </form>
    </AuthShell>
  )
}
