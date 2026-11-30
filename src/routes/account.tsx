import { Link, Outlet, createFileRoute, redirect } from "@tanstack/react-router"
import {
  ArrowSquareOutIcon,
  HouseSimpleIcon,
  MapPinIcon,
  PackageIcon,
  PulseIcon,
  RobotIcon,
  ShieldCheckIcon,
  SignOutIcon,
  UserIcon,
  WalletIcon,
} from "@phosphor-icons/react"
import { Container } from "@/components/ui/container"
import { useSignOut } from "@/components/account/parts"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/account")({
  beforeLoad: ({ context, location }) => {
    if (!context.viewer.user) throw redirect({ to: "/signin", search: { redirect: location.href } })
    return { user: context.viewer.user }
  },
  head: () => pageHead({ title: "Your account", description: "Your orders, addresses, wallet and security settings." }),
  component: AccountLayout,
})

const nav = [
  { to: "/account", label: "Overview", icon: HouseSimpleIcon, exact: true },
  { to: "/account/orders", label: "Orders", icon: PackageIcon },
  { to: "/account/addresses", label: "Addresses", icon: MapPinIcon },
  { to: "/account/wallet", label: "Wallet", icon: WalletIcon },
  { to: "/account/agents", label: "Agents & API", icon: RobotIcon },
  { to: "/account/activity", label: "Activity", icon: PulseIcon },
  { to: "/account/security", label: "Security", icon: ShieldCheckIcon },
  { to: "/account/profile", label: "Profile", icon: UserIcon },
] as const

function AccountLayout() {
  const { user } = Route.useRouteContext()
  const signOut = useSignOut()
  const item =
    "flex h-11 shrink-0 items-center gap-2.5 rounded-full px-4 text-[0.9375rem] whitespace-nowrap text-ink-2 transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] hover:bg-paper-2 hover:text-ink active:scale-[0.97] lg:w-full lg:rounded-xl"
  return (
    <Container className="pt-8 sm:pt-12">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-clay-dark">Your account</p>
      <h1 className="font-display mt-2 mb-6 text-4xl leading-tight sm:mb-8 sm:text-5xl">{user.name}</h1>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <nav aria-label="Account" className="-mx-5 flex gap-1 overflow-x-auto px-5 pb-1 [scrollbar-width:none] sm:-mx-8 sm:px-8 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden">
            {nav.map(({ to, label, icon: Icon, ...rest }) => (
              <Link
                key={to}
                to={to}
                activeOptions={{ exact: "exact" in rest }}
                activeProps={{ className: "bg-paper-2 !text-ink font-medium", "aria-current": "page" }}
                className={item}
              >
                <Icon size={18} /> {label}
              </Link>
            ))}
            <button type="button" onClick={signOut} className={`${item} hidden lg:flex`}>
              <SignOutIcon size={18} /> Sign out
            </button>
          </nav>
          <a href="/openapi.json" className="mt-4 hidden items-center gap-1.5 px-4 text-xs text-ink-3 hover:text-ink lg:inline-flex">
            API reference <ArrowSquareOutIcon size={12} />
          </a>
        </aside>
        <div className="min-w-0 pb-4">
          <Outlet />
        </div>
      </div>
    </Container>
  )
}
