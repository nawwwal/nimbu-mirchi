const SITE = "Nimbu Mirchi"

export function pageHead(opts: {
  title?: string
  description: string
  image?: string
  type?: "website" | "product" | "article"
  jsonLd?: object
}) {
  const title = opts.title ? `${opts.title} · ${SITE}` : `${SITE} · Indian homeware with a sense of humour`
  return {
    meta: [
      { title },
      { name: "description", content: opts.description },
      { property: "og:title", content: title },
      { property: "og:description", content: opts.description },
      { property: "og:type", content: opts.type ?? "website" },
      { property: "og:site_name", content: SITE },
      ...(opts.image ? [{ property: "og:image", content: opts.image }] : []),
      { name: "twitter:card", content: opts.image ? "summary_large_image" : "summary" },
      ...(opts.jsonLd ? [{ "script:ld+json": opts.jsonLd }] : []),
    ],
  }
}
