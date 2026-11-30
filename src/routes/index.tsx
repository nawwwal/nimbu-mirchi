import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowRightIcon, DropIcon, LeafIcon, TreeIcon } from "@phosphor-icons/react"
import { categories, products } from "@/data/catalog"
import { Container, SectionHeading } from "@/components/ui/container"
import { buttonClass } from "@/components/ui/button"
import { Rating } from "@/components/ui/rating"
import { ProductGrid, ImageBox } from "@/components/shop/product-card"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/")({
  head: () =>
    pageHead({
      description:
        "Stoneware, linen, oak and glass for the everyday. Considered homeware from Nimbu Mirchi, with free shipping over $120.",
      image: "/images/hero/home.webp",
    }),
  loader: () => {
    const featured = products.filter((p) => p.featured).slice(0, 8)
    const arrivals = products.filter((p) => p.isNew).slice(0, 4)
    const quotes = products
      .flatMap((p) => p.reviews.filter((r) => r.rating === 5 && r.body.length > 60).map((r) => ({ ...r, product: p })))
      .sort((a, b) => b.body.length - a.body.length)
    const seen = new Set<string>()
    const testimonials = quotes
      .filter((q) => (seen.has(q.product.slug) ? false : (seen.add(q.product.slug), true)))
      .filter((q) => q.body.length < 260)
      .slice(0, 3)
      .map((q) => ({ id: q.id, author: q.author, title: q.title, body: q.body, productName: q.product.name, productSlug: q.product.slug }))
    return {
      featured: featured.length ? featured : products.slice(0, 8),
      arrivals,
      testimonials,
    }
  },
  component: Home,
})

const materials = [
  {
    icon: DropIcon,
    name: "Stoneware",
    body: "Thrown and glazed by a family-run pottery near Porto, then fired twice at 1,240°C. The reactive glazes pool and break differently on every piece.",
  },
  {
    icon: LeafIcon,
    name: "Washed linen",
    body: "European flax, woven in Lithuania and stone-washed until it's soft from the first night. It gets better each time it goes through the machine.",
  },
  {
    icon: TreeIcon,
    name: "Solid oak",
    body: "FSC-certified oak, finished with food-safe oil rather than lacquer, so boards and stands can be sanded back and re-oiled for decades.",
  },
]

function Home() {
  const { featured, arrivals, testimonials } = Route.useLoaderData()
  return (
    <>
      {/* Hero */}
      <Container className="pt-5 sm:pt-8">
        <section className="relative overflow-hidden rounded-3xl bg-paper-2">
          <div className="relative aspect-[4/3] md:aspect-[16/9]">
            <img
              src="/images/hero/home.webp"
              alt="Stoneware mugs and a linen throw on an oak table in morning light"
              width={1600}
              height={900}
              fetchPriority="high"
              className="absolute inset-0 size-full object-cover object-right"
              onError={(e) => (e.currentTarget.style.visibility = "hidden")}
            />
            <span className="img-outline absolute inset-0 rounded-3xl" aria-hidden />
          </div>
          <div className="px-6 py-9 sm:px-10 md:absolute md:inset-y-0 md:left-0 md:flex md:w-[52%] md:flex-col md:justify-center md:p-14 lg:p-20">
            <p className="rise-in text-xs font-medium uppercase tracking-[0.16em] text-clay-dark">Autumn collection</p>
            <h1 className="rise-in font-display mt-4 text-[2.5rem] leading-[1.05] sm:text-5xl lg:text-6xl" style={{ animationDelay: "80ms" }}>
              Everyday things, made to be kept.
            </h1>
            <p className="rise-in mt-5 max-w-md text-base leading-relaxed text-ink-2 sm:text-lg" style={{ animationDelay: "160ms" }}>
              Stoneware, linen and oak for the table, the bed and the corner by the window. Free shipping over $120.
            </p>
            <div className="rise-in mt-8 flex flex-wrap gap-3" style={{ animationDelay: "240ms" }}>
              <Link to="/c/$category" params={{ category: "tableware" }} className={buttonClass({ size: "lg" })}>
                Shop tableware
              </Link>
              <Link to="/about" className={buttonClass({ variant: "secondary", size: "lg" })}>
                Our story
              </Link>
            </div>
          </div>
        </section>
      </Container>

      {/* Categories */}
      <Container className="mt-20 sm:mt-28">
        <SectionHeading eyebrow="Shop by room" title="Find your corner" />
        <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-3">
          {categories.map((c) => (
            <li key={c.slug}>
              <Link to="/c/$category" params={{ category: c.slug }} className="group block rounded-2xl">
                <div className="overflow-hidden rounded-2xl">
                  <div className="transition-transform duration-500 ease-[var(--ease-out)] group-hover:scale-[1.03]">
                    <ImageBox src={c.image} alt="" />
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between px-0.5">
                  <h3 className="font-display text-xl sm:text-2xl">{c.name}</h3>
                  <ArrowRightIcon size={18} className="text-ink-3 transition-transform duration-200 ease-[var(--ease-out)] group-hover:translate-x-1" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Container>

      {/* Featured */}
      <Container className="mt-20 sm:mt-28">
        <SectionHeading
          eyebrow="Most loved"
          title="The pieces people come back for"
          action={
            <Link to="/search" search={{ q: "" }} className="hidden min-h-11 items-center gap-1.5 text-sm font-medium text-ink-2 hover:text-ink sm:inline-flex">
              Shop everything <ArrowRightIcon size={14} />
            </Link>
          }
        />
        <ProductGrid products={featured} />
      </Container>

      {/* Story strip */}
      <section className="mt-20 bg-paper-2 sm:mt-28">
        <Container className="grid items-center gap-10 py-16 md:grid-cols-2 md:gap-16 md:py-24">
          <div className="overflow-hidden rounded-3xl">
            <ImageBox src="/images/hero/story.webp" alt="A potter trimming the foot of a stoneware bowl" className="md:aspect-[5/4]" />
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.16em] text-clay-dark">Since 2019</p>
            <h2 className="font-display mt-3 text-3xl leading-tight sm:text-4xl">Small workshops. Slow batches. Nothing we wouldn&rsquo;t use ourselves.</h2>
            <p className="mt-5 max-w-lg leading-relaxed text-ink-2">
              Nimbu Mirchi began with a single mug and a potter in Portugal who wouldn&rsquo;t compromise on the glaze. We still work with the people who make
              what we sell, visit every workshop each year, and only add a piece once it has lived in our own kitchens for a season.
            </p>
            <Link to="/about" className={buttonClass({ variant: "secondary", size: "lg", className: "mt-8" })}>
              Read our story <ArrowRightIcon size={16} />
            </Link>
          </div>
        </Container>
      </section>

      {/* New arrivals */}
      {arrivals.length ? (
        <Container className="mt-20 sm:mt-28">
          <SectionHeading eyebrow="Just in" title="New arrivals" />
          <ProductGrid products={arrivals} />
        </Container>
      ) : null}

      {/* Materials */}
      <Container className="mt-20 sm:mt-28">
        <SectionHeading eyebrow="What we work with" title="Honest materials" />
        <ul className="grid gap-4 md:grid-cols-3">
          {materials.map((m) => (
            <li key={m.name} className="rounded-3xl bg-card p-7 shadow-[var(--shadow-card)]">
              <span className="grid size-11 place-items-center rounded-2xl bg-moss-soft text-moss">
                <m.icon size={22} />
              </span>
              <h3 className="font-display mt-5 text-2xl">{m.name}</h3>
              <p className="mt-2 leading-relaxed text-ink-2">{m.body}</p>
            </li>
          ))}
        </ul>
      </Container>

      {/* Testimonials */}
      {testimonials.length ? (
        <Container className="mt-20 sm:mt-28">
          <SectionHeading eyebrow="In their words" title="Kind notes from our customers" />
          <ul className="grid gap-8 md:grid-cols-3">
            {testimonials.map((t) => (
              <li key={t.id} className="flex flex-col border-t border-ink pt-5">
                <Rating value={5} size={14} />
                <blockquote className="font-display mt-4 text-xl leading-snug">&ldquo;{t.body}&rdquo;</blockquote>
                <p className="mt-4 text-sm text-ink-2">
                  {t.author} on{" "}
                  <Link to="/p/$slug" params={{ slug: t.productSlug }} className="underline underline-offset-4 hover:text-ink">
                    {t.productName}
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </Container>
      ) : null}
    </>
  )
}
