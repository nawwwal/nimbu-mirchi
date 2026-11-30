import { createFileRoute, Link } from "@tanstack/react-router"
import { InfoPage } from "@/components/layout/info-page"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/terms")({
  head: () => pageHead({ title: "Terms of sale", description: "The terms that apply when you shop with Nimbu Mirchi: orders, pricing, payment, delivery and returns." }),
  component: () => (
    <InfoPage eyebrow="Company" title="Terms of sale" intro="Last updated 1 September 2026. By placing an order you agree to the terms below.">
      <h2>Orders</h2>
      <p>An order is accepted when we send you a confirmation email. We may decline or cancel an order if an item is out of stock, a price was shown in error, or we suspect fraud, and in that case you will be refunded in full.</p>
      <h2>Prices and payment</h2>
      <p>Prices are in Indian rupees and include GST. Shipping is shown separately at checkout. You can pay online (UPI, cards, netbanking) or from your wallet balance. Wallet balances do not expire and cannot be exchanged for cash outside of a refund to the original payment method.</p>
      <h2>Delivery</h2>
      <p>Delivery estimates are given in good faith but are not guaranteed. Risk passes to you when the parcel is delivered. See our <Link to="/shipping">shipping page</Link> for rates and times.</p>
      <h2>Returns and faulty goods</h2>
      <p>You may return most items within 30 days of delivery as set out in our <Link to="/returns">returns policy</Link>. Nothing here limits your statutory rights regarding faulty goods.</p>
      <h2>Handmade products</h2>
      <p>Many of our pieces are made by hand. Small variations in colour, shape, grain and glaze are normal and are not defects.</p>
      <h2>Accounts and connected apps</h2>
      <p>You are responsible for keeping your sign-in details secure. If you connect an app or assistant to your account, purchases it makes within the spending limits you set are your purchases, and you can disconnect it at any time from your account.</p>
      <h2>Contact</h2>
      <p>Nimbu Mirchi, <a href="mailto:hello@nimbumirchi.in">hello@nimbumirchi.in</a>.</p>
    </InfoPage>
  ),
})
