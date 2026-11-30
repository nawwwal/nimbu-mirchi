import { createFileRoute, Link } from "@tanstack/react-router"
import { InfoPage } from "@/components/layout/info-page"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/shipping")({
  head: () => pageHead({ title: "Shipping", description: "Delivery times and costs for Nimbu Mirchi orders across India. Free standard shipping over ₹1,499." }),
  component: () => (
    <InfoPage
      eyebrow="Help"
      title="Shipping"
      intro="Orders are packed by hand in our Jaipur and Bengaluru warehouses and leave within one to two working days. Brass, glass and terracotta travel in recycled paper and kraft board, never thermocol."
    >
      <h2>Rates and delivery times</h2>
      <table>
        <thead>
          <tr><th>Service</th><th>Delivery time</th><th>Cost</th></tr>
        </thead>
        <tbody>
          <tr><td>Standard delivery</td><td>4–7 working days</td><td>₹99, free on orders of ₹1,499 or more</td></tr>
          <tr><td>Express delivery</td><td>1–3 working days in metro cities</td><td>₹249</td></tr>
        </tbody>
      </table>
      <p>We deliver to over 19,000 PIN codes across India. The North-East, Ladakh, Andaman and Nicobar and Lakshadweep can take three to five extra days. We do not ship outside India yet.</p>
      <p>Delivery times are counted from dispatch, not from the day you order. Orders placed before 1pm IST on a working day usually go out the same day.</p>

      <h2>Large and fragile pieces</h2>
      <p>Floor lamps, sheesham furniture and planters over 10 kg travel with a surface freight partner and a two-person drop to your door where available. We will message you a delivery window before they leave us.</p>

      <h2>Tracking</h2>
      <p>You will get a tracking link by SMS and email as soon as your parcel is picked up. Orders with several items sometimes arrive in more than one box. You are only charged shipping once.</p>

      <h2>GST and invoices</h2>
      <p>Every price on the site includes GST. Each order comes with a GST invoice in the box.</p>

      <h2>Something wrong with your delivery?</h2>
      <p>If a parcel arrives damaged or goes missing, write to <a href="mailto:hello@nimbumirchi.in">hello@nimbumirchi.in</a> within 7 days with your order number and an unboxing photo or video. We will send a replacement or refund you in full. See also our <Link to="/returns">returns policy</Link>.</p>
    </InfoPage>
  ),
})
