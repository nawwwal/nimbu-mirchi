import { createFileRoute, Link } from "@tanstack/react-router"
import { InfoPage } from "@/components/layout/info-page"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/returns")({
  head: () => pageHead({ title: "Returns", description: "Return anything within 30 days for a full refund. How returns, exchanges and damaged items work at Nimbu Mirchi" }),
  component: () => (
    <InfoPage
      eyebrow="Help"
      title="Returns and exchanges"
      intro="If something is not right for your home, send it back within 30 days of delivery for a refund. We would rather you love what you keep."
    >
      <h2>How to return an order</h2>
      <ul>
        <li>Email <a href="mailto:hello@nimbumirchi.in">hello@nimbumirchi.in</a> with your order number and the items you would like to return.</li>
        <li>We reply within one working day and book a free reverse pickup. If reverse pickup does not reach your PIN code, ship it back yourself and we reimburse up to ₹150.</li>
        <li>Pack the items in their original packaging where you can, and drop the parcel at any carrier location.</li>
        <li>Your refund is issued to the original payment method, or to your Nimbu Mirchi wallet if you prefer, within 3 working days of the parcel reaching us.</li>
      </ul>

      <h2>What we can accept</h2>
      <p>Items must be unused, unwashed and in saleable condition. Linen and towels that have been laundered cannot be returned unless faulty. Candles, and anything made to order or engraved, are final sale.</p>

      <h2>Costs</h2>
      <p>Returns are free. Original shipping charges are not refunded unless the item was faulty or sent in error.</p>

      <h2>Damaged or faulty items</h2>
      <p>Handmade pieces vary slightly in glaze, weave and grain, and that is part of the appeal. A chip, crack, or a defect that affects use is another matter. Email us a photo within 14 days of delivery and we will replace it or refund it in full, including shipping, and you do not need to send the damaged item back.</p>

      <h2>Exchanges</h2>
      <p>The quickest way to exchange is to place a new order for the item you want and return the original. That way the new piece is on its way to you straight away. Questions? Visit the <Link to="/help">help centre</Link>.</p>
    </InfoPage>
  ),
})
