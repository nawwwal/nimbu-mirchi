import { HeadContent, Link, Outlet, Scripts, createRootRoute } from "@tanstack/react-router"
import appCss from "../styles.css?url"
import { ViewerProvider, loadViewer } from "@/components/layout/viewer"
import { BagProvider } from "@/components/cart/bag-drawer"
import { AnnouncementBar, Header } from "@/components/layout/header"
import { Footer } from "@/components/layout/footer"
import { ToastProvider } from "@/components/ui/toast"
import { Container } from "@/components/ui/container"
import { buttonClass } from "@/components/ui/button"
import { WebMcpTools } from "@/webmcp/WebMcpTools"
import { RouteProgress } from "@/components/layout/route-progress"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Nimbu Mirchi · Considered homeware" },
      {
        name: "description",
        content: "Brass, terracotta, block-print cotton and wood for homes with a sense of humour. Shipped free across India over ₹1,499.",
      },
      { name: "theme-color", content: "#e8ebdc" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preload", href: "/fonts/katagami/KatagamiSans.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "preload", href: "/fonts/katagami/KatagamiSerif.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/favicon.ico", sizes: "any" },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "alternate", type: "text/markdown", href: "/index.md", title: "Markdown" },
    ],
  }),
  beforeLoad: async () => ({ viewer: await loadViewer() }),
  shellComponent: RootDocument,
  component: RootLayout,
  notFoundComponent: NotFound,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function RootLayout() {
  const { viewer } = Route.useRouteContext()
  return (
    <ViewerProvider initial={viewer}>
      <ToastProvider>
      <BagProvider>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
        >
          Skip to content
        </a>
        <RouteProgress />
        <AnnouncementBar />
        <Header />
        <main id="main" className="min-h-[60svh]">
          <Outlet />
        </main>
        <Footer />
        <WebMcpTools />
      </BagProvider>
      </ToastProvider>
    </ViewerProvider>
  )
}

function NotFound() {
  return (
    <Container className="py-32 text-center">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-clay-dark">404</p>
      <h1 className="font-display mt-3 text-4xl sm:text-5xl">We can&rsquo;t find that page</h1>
      <p className="mx-auto mt-4 max-w-md text-ink-2">It may have moved, or the link might be mistyped. The shop is a good place to start again.</p>
      <Link to="/" className={buttonClass({ size: "lg", className: "mt-8" })}>
        Back to the shop
      </Link>
    </Container>
  )
}
