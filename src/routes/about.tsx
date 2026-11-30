import { createFileRoute, Link } from "@tanstack/react-router"
import { InfoPage } from "@/components/layout/info-page"
import { ImageBox } from "@/components/shop/product-card"
import { buttonClass } from "@/components/ui/button"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/about")({
  head: () => pageHead({ title: "Our story", description: "Nimbu Mirchi began with a lemon, seven chillies and fifty brass lotas from Moradabad. Meet the workshops and the thinking behind the shop.", image: "/images/hero/story.webp" }),
  component: () => (
    <InfoPage
      eyebrow="Our story"
      title="A lemon, seven chillies, and a long list of things we wanted to keep."
      intro="Nimbu Mirchi started in 2021 in a rented flat in Jaipur, when two cousins hung a lemon and seven chillies on their new front door and the landlord said it was the only honest piece of decor in the building."
    >
      <div className="not-prose -mt-2 mb-10 overflow-hidden rounded-3xl">
        <ImageBox src="/images/hero/story.webp" alt="An artisan at work in a small Indian workshop" eager />
      </div>
      <p>Meher had spent years sourcing for export houses. Kabir ran a small design studio. Between them they owned a lot of brass that tarnished overnight, bedsheets that bled in the first wash and planters that cracked in the first summer. A family of brass casters in Moradabad agreed to make fifty lotas to Meher&rsquo;s drawing. They sold out in nine days, mostly to aunties.</p>
      <h2>How we choose</h2>
      <p>We add a piece only after it has survived one monsoon, one Diwali and one visit from our nephew. If it rusts, if the lid sticks, if it looks better in the photograph than on the shelf, it does not go on sale. That is why the catalogue is small and changes slowly.</p>
      <h2>The people who make it</h2>
      <p>Brass and kansa come from casters in Moradabad. Terracotta and blue pottery from Khurja and Kutch. Block-print cotton from printers in Bagru and Sanganer. Lacquered toys from turners in Channapatna, and sheesham and mango wood from carvers in Saharanpur. We visit every workshop each year, and we pay on delivery rather than haggling over price.</p>
      <h2>Made to last, wrapped to match</h2>
      <p>Every box is packed in recycled paper and kraft board. We repair what we can: brass can be re-polished, wood can be re-oiled, and we will tell you how. If something does fail, we replace it.</p>
      <Link to="/c/$category" params={{ category: "living" }} className={buttonClass({ size: "lg", className: "mt-8 !text-paper no-underline" })}>
        Start with the charm
      </Link>
    </InfoPage>
  ),
})
