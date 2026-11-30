import { createFileRoute, Link } from "@tanstack/react-router"
import { EnvelopeSimpleIcon, ClockIcon, TruckIcon } from "@phosphor-icons/react"
import { InfoPage } from "@/components/layout/info-page"
import { Accordion } from "@/components/ui/accordion"
import { pageHead } from "@/components/seo"

const faqs: { q: string; a: React.ReactNode }[] = [
  { q: "Where is my order?", a: <>Once your parcel is picked up you get a tracking link by SMS and email. Standard delivery takes 4 to 7 working days. See <Link to="/shipping" className="underline underline-offset-4">shipping</Link> for every region.</> },
  { q: "Can I change or cancel my order?", a: "We pack quickly, but if you write to us within two hours of ordering we can usually change the address, swap a size or cancel. After that the parcel is on its way and you can return it instead." },
  { q: "How do I pay?", a: "At checkout you can pay online with UPI, cards or netbanking, or from your Nimbu Mirchi wallet balance. We never see or store your full card number." },
  { q: "Do you have cash on delivery?", a: "Not yet. Our delivery partners would like it, our accountant would not." },
  { q: "What is the wallet?", a: "Every account has a wallet, a store balance in rupees that you can top up online. It is the quickest way to check out, and refunds can be sent straight back to it." },
  { q: "Are the colours accurate?", a: "We photograph in daylight and do not retouch colour, but natural dyes, brass and hand-glazed pieces vary between batches and screens. If a piece looks different in your home, you can return it within 30 days." },
  { q: "How do I care for brass?", a: "Wipe it dry after use. To bring back the shine, rub with half a lemon and a pinch of salt, rinse and dry. Yes, the lemon is on brand." },
  { q: "Is the nimbu-mirchi charm real?", a: "Yes. The lemon and chillies are fresh and dry out in about a week, which is the point. Refill packs ship every Saturday." },
  { q: "Do you ship outside India?", a: <>Not yet. We deliver to over 19,000 PIN codes across India. Details are on our <Link to="/shipping" className="underline underline-offset-4">shipping page</Link>.</> },
  { q: "How do returns work?", a: <>You have 30 days from delivery. Email us and we book a free reverse pickup. <Link to="/returns" className="underline underline-offset-4">Read the full policy</Link>.</> },
  { q: "Can I send it as a gift?", a: "Yes. Add a note at checkout and we will leave the price off the packing slip. Shagun envelope not included." },
]

export const Route = createFileRoute("/help")({
  head: () => pageHead({ title: "Help and contact", description: "Answers to common questions about orders, shipping, returns and care, and how to reach the Nimbu Mirchi team." }),
  component: () => (
    <InfoPage eyebrow="Help" title="How can we help?" intro="Most questions are answered below. If yours is not, a real person reads every message and replies within one working day." wide>
      <div className="grid gap-12 lg:grid-cols-[1.6fr_1fr] lg:gap-20">
        <div>
          <h2 className="!mt-0">Frequently asked</h2>
          <div className="border-t border-line">
            {faqs.map((f) => (
              <Accordion key={f.q} title={f.q}>
                <p>{f.a}</p>
              </Accordion>
            ))}
          </div>
        </div>
        <aside>
          <div className="rounded-3xl bg-paper-2 p-7 lg:sticky lg:top-24">
            <h2 className="!mt-0">Contact us</h2>
            <ul className="!mt-5 !list-none !p-0 space-y-5">
              <li className="flex gap-3">
                <EnvelopeSimpleIcon size={20} className="mt-0.5 shrink-0 text-clay" />
                <span><span className="block font-medium text-ink">Email</span><a href="mailto:hello@nimbumirchi.in">hello@nimbumirchi.in</a></span>
              </li>
              <li className="flex gap-3">
                <ClockIcon size={20} className="mt-0.5 shrink-0 text-clay" />
                <span><span className="block font-medium text-ink">Hours</span>Monday to Saturday, 10am to 7pm IST. We reply within one working day.</span>
              </li>
              <li className="flex gap-3">
                <TruckIcon size={20} className="mt-0.5 shrink-0 text-clay" />
                <span><span className="block font-medium text-ink">Order questions</span>Include your order number and we can answer in one go.</span>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </InfoPage>
  ),
})
