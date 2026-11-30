import { Link, createFileRoute } from "@tanstack/react-router"
import { listOrders } from "@/server/fns/orders"
import { listPaymentRequests } from "@/server/fns/payment-links"
import { buttonClass } from "@/components/ui/button"
import { AccountHeading, Empty, OrderRow, PaymentRequestRow, SubHeading } from "@/components/account/parts"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/account/orders")({
  loader: async () => {
    const [orders, requests] = await Promise.all([listOrders(), listPaymentRequests()])
    return { orders, requests }
  },
  head: () => pageHead({ title: "Your orders", description: "Track, cancel or return your Nimbu Mirchi orders." }),
  component: Orders,
})

function Orders() {
  const { orders, requests } = Route.useLoaderData()
  const open = requests.filter((r) => r.status === "open")
  // Paid requests already show up as orders; keep the ones that didn't become one.
  const past = requests.filter((r) => r.status !== "open" && r.status !== "paid").slice(0, 5)
  return (
    <div className="space-y-12">
      {open.length ? (
        <section>
          <SubHeading title="Waiting for you" intro="Your agents put these orders together and asked you to pay. Each request stays open for 30 minutes." />
          <div className="space-y-3">{open.map((r) => <PaymentRequestRow key={r.id} request={r} />)}</div>
        </section>
      ) : null}
      <div>
        <AccountHeading title="Orders" intro="Track deliveries, cancel an order before it ships, or start a return." />
        {orders.length ? (
          <div className="space-y-3">{orders.map((o) => <OrderRow key={o.number} order={o} />)}</div>
        ) : (
          <Empty title="No orders yet" body="Once you place an order it will appear here." action={<Link to="/" className={buttonClass()}>Start shopping</Link>} />
        )}
      </div>
      {past.length ? (
        <section>
          <SubHeading title="Earlier payment requests" />
          <div className="space-y-3">{past.map((r) => <PaymentRequestRow key={r.id} request={r} />)}</div>
        </section>
      ) : null}
    </div>
  )
}
