import { useState, type FormEvent } from "react"
import { Link } from "@tanstack/react-router"
import { CheckIcon, LockSimpleIcon } from "@phosphor-icons/react"
import { categories } from "@/data/catalog"
import { Container } from "@/components/ui/container"
import { Input } from "@/components/ui/field"
import { Button } from "@/components/ui/button"

const colTitle = "mb-4 text-xs font-medium uppercase tracking-[0.14em] text-ink-3"
const colLink = "inline-flex min-h-8 items-center text-[0.9375rem] text-ink-2 transition-colors duration-150 hover:text-ink"

export function Footer() {
  const [email, setEmail] = useState("")
  const [done, setDone] = useState(false)

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!email.includes("@")) return
    setDone(true)
  }

  return (
    <footer className="mt-24 border-t border-line bg-paper-2">
      <Container className="py-14">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
          <div>
            <p className="font-display text-3xl">
              Nimbu <span className="text-clay">&amp;</span> Mirchi
            </p>
            <p className="mt-3 max-w-sm text-[0.9375rem] leading-relaxed text-ink-2">
              Indian homeware with a sense of humour. Notes on new pieces, restocks and festival drops, once or twice a month.
            </p>
            {done ? (
              <p className="mt-5 flex items-center gap-2 rounded-xl bg-moss-soft px-4 py-3 text-sm text-moss" role="status">
                <CheckIcon size={16} weight="bold" /> Thank you. You&rsquo;re on the list.
              </p>
            ) : (
              <form onSubmit={onSubmit} className="mt-5 flex max-w-sm gap-2">
                <Input type="email" required placeholder="Your email" aria-label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} />
                <Button type="submit" variant="primary">Join</Button>
              </form>
            )}
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            <div>
              <h3 className={colTitle}>Shop</h3>
              <ul>
                {categories.map((c) => (
                  <li key={c.slug}>
                    <Link to="/c/$category" params={{ category: c.slug }} className={colLink}>{c.name}</Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className={colTitle}>Help</h3>
              <ul>
                <li><Link to="/help" className={colLink}>FAQ &amp; contact</Link></li>
                <li><Link to="/shipping" className={colLink}>Shipping</Link></li>
                <li><Link to="/returns" className={colLink}>Returns</Link></li>
                <li><Link to="/account" className={colLink}>Your account</Link></li>
              </ul>
            </div>
            <div>
              <h3 className={colTitle}>Company</h3>
              <ul>
                <li><Link to="/about" className={colLink}>Our story</Link></li>
                <li><Link to="/privacy" className={colLink}>Privacy</Link></li>
                <li><Link to="/terms" className={colLink}>Terms</Link></li>
                <li><a href="mailto:hello@nimbumirchi.in" className={colLink}>hello@nimbumirchi.in</a></li>
              </ul>
            </div>
          </div>
        </div>
        <div className="mt-14 flex flex-col gap-3 border-t border-line pt-6 text-sm text-ink-3 sm:flex-row sm:items-center sm:justify-between">
          <p>&copy; {new Date().getFullYear()} Nimbu Mirchi All rights reserved.</p>
          <p className="flex items-center gap-1.5">
            <LockSimpleIcon size={14} /> Secure checkout by Mirchi Pay
          </p>
        </div>
      </Container>
    </footer>
  )
}
