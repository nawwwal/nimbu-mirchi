import { useEffect, useRef, useState, type FormEvent } from "react"
import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import { HandbagIcon, ListIcon, MagnifyingGlassIcon, UserIcon, XIcon } from "@phosphor-icons/react"
import { categories } from "@/data/catalog"
import { Container } from "@/components/ui/container"
import { cn } from "@/components/ui/cn"
import { useViewer } from "./viewer"

const iconBtn =
  "relative grid size-11 place-items-center rounded-full text-ink transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-paper-2 active:scale-[0.96]"

export function AnnouncementBar() {
  return (
    <div className="bg-ink text-paper">
      <Container className="flex h-9 items-center justify-center text-center text-[0.8125rem] tracking-wide">
        <p>Free shipping on orders over ₹1,499 · Easy 30-day returns</p>
      </Container>
    </div>
  )
}

export function Header() {
  const { user, cartCount } = useViewer()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const [menuOpen, setMenuOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [q, setQ] = useState("")
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setMenuOpen(false)
    setSearchOpen(false)
  }, [pathname])
  useEffect(() => {
    if (searchOpen) searchRef.current?.focus()
  }, [searchOpen])

  function onSearch(e: FormEvent) {
    e.preventDefault()
    const term = q.trim()
    if (!term) return
    void navigate({ to: "/search", search: { q: term } })
  }

  const accountHref = user ? ("/account" as const) : ("/signin" as const)

  return (
    <header className="sticky top-0 z-40 border-b border-line/80 bg-paper/90 backdrop-blur-md">
      <Container className="flex h-16 items-center gap-2">
        <button
          className={cn(iconBtn, "-ml-2 lg:hidden")}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((v) => !v)}
        >
          {menuOpen ? <XIcon size={22} /> : <ListIcon size={22} />}
        </button>

        <Link to="/" className="font-display text-2xl tracking-tight whitespace-nowrap" aria-label="Nimbu Mirchi home">
          Nimbu <span className="text-clay">&amp;</span> Mirchi
        </Link>

        <nav aria-label="Shop" className="ml-10 hidden items-center gap-1 lg:flex">
          {categories.map((c) => (
            <Link
              key={c.slug}
              to="/c/$category"
              params={{ category: c.slug }}
              className="rounded-full px-3.5 py-2 text-[0.9375rem] text-ink-2 transition-colors duration-150 hover:bg-paper-2 hover:text-ink"
              activeProps={{ className: "text-ink bg-paper-2" }}
            >
              {c.name}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center">
          <button className={iconBtn} aria-label="Search" aria-expanded={searchOpen} onClick={() => setSearchOpen((v) => !v)}>
            <MagnifyingGlassIcon size={22} />
          </button>
          <Link to={accountHref} className={iconBtn} aria-label={user ? `Account for ${user.firstName}` : "Sign in"}>
            <UserIcon size={22} weight={user ? "fill" : "regular"} />
          </Link>
          <Link to="/cart" className={cn(iconBtn, "-mr-2")} aria-label={`Bag, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}>
            <HandbagIcon size={22} />
            {cartCount > 0 ? (
              <span className="absolute top-1 right-0.5 grid min-w-[18px] place-items-center rounded-full bg-clay px-1 text-[0.6875rem] leading-[18px] font-semibold text-white tabular-nums">
                {cartCount}
              </span>
            ) : null}
          </Link>
        </div>
      </Container>

      {searchOpen ? (
        <div className="border-t border-line/80 bg-paper">
          <Container className="py-3">
            <form onSubmit={onSearch} role="search" className="relative">
              <MagnifyingGlassIcon size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-ink-3" />
              <input
                ref={searchRef}
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search mugs, linen, lamps…"
                aria-label="Search the shop"
                className="h-12 w-full rounded-full bg-card pr-5 pl-11 text-base shadow-[inset_0_0_0_1px_var(--color-line)] placeholder:text-ink-3 focus-visible:shadow-[inset_0_0_0_2px_var(--color-clay)] focus-visible:outline-none"
              />
            </form>
          </Container>
        </div>
      ) : null}

      {menuOpen ? (
        <nav aria-label="Shop" className="border-t border-line/80 bg-paper lg:hidden">
          <Container className="flex flex-col py-2">
            {categories.map((c) => (
              <Link
                key={c.slug}
                to="/c/$category"
                params={{ category: c.slug }}
                className="font-display flex h-14 items-center justify-between border-b border-line/60 text-xl"
              >
                {c.name}
              </Link>
            ))}
            <Link to="/about" className="flex h-12 items-center text-[0.9375rem] text-ink-2">Our story</Link>
            <Link to="/help" className="flex h-12 items-center text-[0.9375rem] text-ink-2">Help</Link>
          </Container>
        </nav>
      ) : null}
    </header>
  )
}
