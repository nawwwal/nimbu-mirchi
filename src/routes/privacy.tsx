import { createFileRoute } from "@tanstack/react-router"
import { InfoPage } from "@/components/layout/info-page"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/privacy")({
  head: () => pageHead({ title: "Privacy policy", description: "What Nimbu Mirchi collects, why, and the choices you have over your information." }),
  component: () => (
    <InfoPage eyebrow="Company" title="Privacy policy" intro="Last updated 1 September 2026. We collect only what we need to take your order and look after your account.">
      <h2>What we collect</h2>
      <ul>
        <li><strong>Account details:</strong> your name, email address and a hashed password. We never store your password itself.</li>
        <li><strong>Orders:</strong> items, delivery address, and totals, so we can fulfil and support your order.</li>
        <li><strong>Payment:</strong> online payments are handled by Razorpay. We keep the Razorpay payment id and the method label Razorpay returns (for example a card network and last four digits, or a UPI id), never a full card number or security code.</li>
        <li><strong>Technical data:</strong> a session cookie to keep you signed in and your bag saved, and basic request logs for security and diagnosing errors.</li>
      </ul>
      <h2>How we use it</h2>
      <p>To deliver orders, process payments and refunds, answer your questions, and keep the shop secure. If you join the newsletter we also use your email to send news about new pieces, and every message includes an unsubscribe link.</p>
      <h2>Who we share it with</h2>
      <p>Carriers receive your name, address and phone number to deliver your parcel. Our hosting provider stores data on our behalf. We do not sell your information and we do not share it for advertising.</p>
      <h2>Cookies</h2>
      <p>We use only the cookies the shop needs to work: a session cookie, and small cookies that remember your bag count and name. There are no advertising trackers.</p>
      <h2>Your choices</h2>
      <p>You can ask for a copy of your data, to correct it, or to delete your account at any time by emailing <a href="mailto:hello@nimbumirchi.in">hello@nimbumirchi.in</a>. We keep order records for seven years where tax law requires it.</p>
      <h2>Contact</h2>
      <p>Questions about this policy? Write to <a href="mailto:hello@nimbumirchi.in">hello@nimbumirchi.in</a>.</p>
    </InfoPage>
  ),
})
