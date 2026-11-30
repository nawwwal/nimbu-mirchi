import type { CategorySlug, Product, ProductOption, Review, Variant } from "./types"

/** Build options + variants from rows: [sku, ...optionValues, priceCents, stock]. */
function grid(names: string[], rows: (string | number)[][]): { options: ProductOption[]; variants: Variant[] } {
  const options: ProductOption[] = names.map((name) => ({ name, values: [] }))
  const variants: Variant[] = rows.map((row) => {
    const opts: Record<string, string> = {}
    names.forEach((n, i) => {
      const val = row[i + 1] as string
      opts[n] = val
      const o = options[i]
      if (!o.values.includes(val)) o.values.push(val)
    })
    return { sku: row[0] as string, options: opts, price: row[names.length + 1] as number, stock: row[names.length + 2] as number }
  })
  return { options, variants }
}

type ReviewRow = [author: string, rating: 1 | 2 | 3 | 4 | 5, title: string, body: string, date: string]

function reviews(slug: string, rows: ReviewRow[]): Review[] {
  return rows.map(([author, rating, title, body, date], i) => ({ id: `${slug}-r${i + 1}`, author, rating, title, body, date }))
}

interface Spec {
  slug: string
  name: string
  category: CategorySlug
  tagline: string
  description: string
  details: string[]
  care: string
  names: string[]
  rows: (string | number)[][]
  rating: number
  reviewCount: number
  reviews: ReviewRow[]
  tags: string[]
  compareAtPrice?: number
  featured?: boolean
  isNew?: boolean
}

function product(s: Spec): Product {
  const { options, variants } = grid(s.names, s.rows)
  return {
    slug: s.slug,
    name: s.name,
    category: s.category,
    tagline: s.tagline,
    description: s.description,
    details: s.details,
    care: s.care,
    price: Math.min(...variants.map((v) => v.price)),
    ...(s.compareAtPrice ? { compareAtPrice: s.compareAtPrice } : {}),
    options,
    variants,
    image: `/images/products/${s.slug}.webp`,
    rating: s.rating,
    reviewCount: s.reviewCount,
    reviews: reviews(s.slug, s.reviews),
    tags: s.tags,
    ...(s.featured ? { featured: true } : {}),
    ...(s.isNew ? { isNew: true } : {}),
  }
}

const specs: Spec[] = [
  // ───────────────────────── Tableware ─────────────────────────
  {
    slug: "kansa-thali-set",
    name: "Kansa Thali Set",
    category: "tableware",
    tagline: "Bell-metal thali, two katoris and a glass",
    description:
      "Hammered by hand in Jandiala Guru, where the thathera families have been beating kansa into thalis for generations. It rings softly when you tap it, and meals genuinely taste better on it. Or at least everyone at the table will say so.",
    details: ["Kansa (bell metal, copper and tin alloy)", "Thali 30 cm, katori 150 ml, glass 250 ml", "Set of 4 pieces, hand-hammered", "Made in Jandiala Guru, Punjab"],
    care: "Wash with ash, lemon or mild soap and dry straight away. Never use a dishwasher. Avoid keeping sour food in it overnight.",
    names: ["Size"],
    rows: [
      ["NM-KNS-STD", "Standard", 389900, 14],
      ["NM-KNS-LRG", "Large", 489900, 6],
    ],
    rating: 4.8,
    reviewCount: 126,
    reviews: [
      ["Lakshmi V.", 5, "Feels like my nani's thali", "Heavy, warm in the hand and that little ring when you set it down. Cleaned it with lemon and ash like she did.", "2026-09-12"],
      ["Gurpreet B.", 5, "Proper Jandiala work", "Thathera finish is genuine. Not one dent out of place and the katoris nest neatly.", "2026-07-30"],
      ["Rohit K.", 4, "Beautiful, but it needs babysitting", "Tarnished a bit after a curd rice dinner. Wiped it right away and it was fine. Lesson learned.", "2026-10-18"],
    ],
    tags: ["thali", "kansa", "bell metal", "dinner set", "gift", "diwali", "ayurveda", "handmade"],
    featured: true,
  },
  {
    slug: "kulhad-chai-set",
    name: "Kulhad Chai Set",
    category: "tableware",
    tagline: "Six unglazed clay cups, the way chai should be drunk",
    description:
      "Wheel-thrown in Khurja and fired just once, so the clay stays earthy and slightly porous. Pour in hot chai and you get that faint petrichor smell that no mug has managed to copy. Meant to be loved for a week and then thrown into the garden, but nobody does.",
    details: ["Unglazed terracotta clay", "Set of 6, 150 ml each", "Single-use friendly, reusable with care", "Made in Khurja, Uttar Pradesh"],
    care: "Rinse with warm water and air dry. No dishwasher, no soap soaking. Not microwave safe.",
    names: ["Size"],
    rows: [
      ["NM-KLH-6", "Set of 6", 34900, 120],
      ["NM-KLH-12", "Set of 12", 62900, 45],
      ["NM-KLH-24", "Set of 24", 114900, 0],
    ],
    rating: 3.6,
    reviewCount: 412,
    reviews: [
      ["Ananya S.", 5, "Chai tastes like a railway platform", "Said as a compliment. That smell of wet earth is everything.", "2026-08-02"],
      ["Fatima Q.", 2, "Two of six arrived chipped", "Packing was thin and two rims were chipped. Support replaced them but it took nearly three weeks.", "2026-06-17"],
      ["Bhaskar D.", 3, "Lovely, but delicate", "They crack if you pour in boiling milk too fast. Fine if you warm them first.", "2026-09-29"],
      ["Meera J.", 4, "Perfect for the Diwali party", "Ordered 24 for a get-together. Guests wouldn't stop talking about them.", "2026-11-05"],
    ],
    tags: ["kulhad", "chai", "clay", "terracotta", "tea", "party", "eco friendly", "tableware"],
  },
  {
    slug: "pital-katori-set",
    name: "Pital Katori Set",
    category: "tableware",
    tagline: "Hand-turned brass bowls for dal, raita and everything small",
    description:
      "Spun on a lathe in Moradabad and polished until it looks like a small sunrise. Six little katoris stack neatly and make even Tuesday's dal feel like an occasion. Comes with a lacquered inside so brass and curd stay friends.",
    details: ["Solid brass, lacquered interior", "Set of 6, 120 ml each", "Stackable", "Made in Moradabad, Uttar Pradesh"],
    care: "Wipe with tamarind or lemon and salt to restore shine. Hand wash only.",
    names: ["Finish"],
    rows: [
      ["NM-KAT-POL", "Polished", 119900, 36],
      ["NM-KAT-ANT", "Antique", 129900, 22],
    ],
    rating: 4.5,
    reviewCount: 88,
    reviews: [
      ["Sneha R.", 5, "Brass that actually feels solid", "Weighty, perfectly round, rims are smooth. Using them for achaar and chutneys.", "2026-10-01"],
      ["Arvind M.", 4, "Nice, finish is a touch different from the photo", "The antique finish is darker than shown but I ended up liking it.", "2026-08-26"],
    ],
    tags: ["brass", "katori", "bowls", "moradabad", "dinner", "gift", "tableware"],
  },
  {
    slug: "khurja-dinner-set",
    name: "Khurja Dinner Set",
    category: "tableware",
    tagline: "Twenty-four pieces of cobalt-and-white from the pottery town",
    description:
      "Khurja has been making ceramics for six hundred years, and this set shows what practice does. Cobalt vines on a creamy white glaze, big plates, deep bowls, and enough for six people plus the cousin who always turns up. A proper wedding-gift weight, in the nicest way.",
    details: ["Glazed ceramic", "24 pieces: 6 dinner plates, 6 side plates, 6 bowls, 6 katoris", "Dinner plate 26 cm", "Dishwasher and microwave safe", "Made in Khurja, Uttar Pradesh"],
    care: "Dishwasher safe on a gentle cycle. Avoid thermal shock. Stack with a cloth between plates when storing.",
    names: ["Colour"],
    rows: [
      ["NM-KHJ-BLU", "Cobalt Blue", 549900, 9],
      ["NM-KHJ-GRN", "Bottle Green", 549900, 4],
      ["NM-KHJ-YLW", "Turmeric Yellow", 549900, 0],
    ],
    rating: 4.4,
    reviewCount: 203,
    reviews: [
      ["Kavya N.", 5, "The set for every Sunday lunch", "Wedding gift for my sister and it arrived with zero breakage. Cobalt is deeper in person.", "2026-05-14"],
      ["Imran S.", 4, "Great value", "Plates are a bit heavier than expected, but the glaze is lovely and even.", "2026-09-03"],
      ["Debjani G.", 2, "One plate arrived cracked", "Packed in a cardboard box with barely any filling. Quality is great otherwise but I'd ask for double wrapping.", "2026-11-11"],
    ],
    tags: ["dinner set", "khurja", "ceramic", "blue", "wedding gift", "hosting", "tableware"],
    compareAtPrice: 699900,
  },
  {
    slug: "jaipur-blue-pottery-bowl",
    name: "Jaipur Blue Pottery Bowl",
    category: "tableware",
    tagline: "Quartz-glazed, hand-painted, and not for the oven",
    description:
      "Real Jaipur blue pottery isn't clay at all, it's quartz, glass and gum, so every bowl is slightly unique and entirely hand-painted. Use it for fruit, popcorn, keys or just staring at. A small fraction of a lakh would buy you far worse art.",
    details: ["Quartz-based blue pottery", "Ø 22 cm, H 8 cm", "Hand-painted floral pattern", "Food-safe glaze, not oven safe", "Made in Jaipur, Rajasthan"],
    care: "Hand wash gently. Not for oven, microwave or dishwasher. Dry before storing.",
    names: ["Pattern"],
    rows: [
      ["NM-JBP-FLR", "Floral", 149900, 18],
      ["NM-JBP-FSH", "Fish", 149900, 7],
      ["NM-JBP-GEO", "Geometric", 149900, 11],
    ],
    rating: 4.7,
    reviewCount: 64,
    reviews: [
      ["Vivek A.", 5, "Looks like a museum piece", "The blue is startling. Sitting on the dining table as a centrepiece with oranges in it.", "2026-10-09"],
      ["Rukmini P.", 5, "Beautiful and light", "Lighter than I imagined. The fish pattern is cheeky.", "2026-07-21"],
    ],
    tags: ["blue pottery", "jaipur", "bowl", "decor", "gift", "handpainted", "tableware"],
  },
  {
    slug: "bagru-block-print-napkins",
    name: "Bagru Block-Print Napkins",
    category: "tableware",
    tagline: "Set of six, stamped by hand with natural dyes",
    description:
      "Printed in Bagru using carved teak blocks and mud-resist dyeing, the same way it's been done for centuries. Indigo, madder and iron-black do the colouring, which is why each napkin looks a bit different from its neighbour. Soft enough for your face, sturdy enough for a masala dosa.",
    details: ["100% cotton, natural dyes", "Set of 6, 45 × 45 cm", "Hand block-printed", "Pre-washed", "Made in Bagru, Rajasthan"],
    care: "Wash separately in cold water the first few times. Dry in shade. Colour may soften with each wash, which is the point.",
    names: ["Colour"],
    rows: [
      ["NM-BGN-IND", "Indigo", 129900, 40],
      ["NM-BGN-MAD", "Madder Red", 129900, 28],
      ["NM-BGN-BLK", "Black & Ochre", 129900, 3],
    ],
    rating: 4.6,
    reviewCount: 175,
    reviews: [
      ["Ananya S.", 5, "Soft and so pretty", "Washes beautifully, hasn't faded much yet. Use them daily.", "2026-08-18"],
      ["Siddharth J.", 4, "Colour bled in the first wash", "The madder red tinted my other cloths a little. Wash separately as they say.", "2026-06-09"],
      ["Lakshmi V.", 5, "Even the pattern alignment is good", "I know block prints wander, but these are crisp.", "2026-10-26"],
    ],
    tags: ["napkins", "block print", "bagru", "cotton", "natural dye", "table linen", "tableware"],
  },
  {
    slug: "sheesham-serving-tray",
    name: "Sheesham Serving Tray",
    category: "tableware",
    tagline: "Solid rosewood with brass handles, for chai and snacks",
    description:
      "Cut from a single plank of sheesham in Saharanpur, with brass handles on either end because carrying three cups of tea should be dignified. The grain is dark and glossy, and no two trays match. Sits on the ottoman looking like it owns the place.",
    details: ["Sheesham (Indian rosewood), brass handles", "45 × 30 × 5 cm", "Food-safe finish", "Made in Saharanpur, Uttar Pradesh"],
    care: "Wipe with a damp cloth. Rub with a drop of coconut oil every few months. Keep away from standing water.",
    names: ["Size"],
    rows: [
      ["NM-SHT-M", "Medium", 249900, 15],
      ["NM-SHT-L", "Large", 329900, 8],
    ],
    rating: 4.7,
    reviewCount: 58,
    reviews: [
      ["Rohit K.", 5, "Heavy, handsome, hosts well", "Took it to a house-warming. Three people asked where it's from.", "2026-09-22"],
      ["Tanvi P.", 4, "Beautiful, a bit heavy when loaded", "Brass handles are comfortable but the large with a full tea set gets weighty.", "2026-11-03"],
    ],
    tags: ["tray", "sheesham", "wood", "chai", "hosting", "gift", "tableware"],
  },
  {
    slug: "cutting-chai-glass-set",
    name: "Cutting Chai Glass Set",
    category: "tableware",
    tagline: "Six little glasses and a brass stand, straight out of an Irani café",
    description:
      "Small, thick-walled glasses blown in Firozabad, the glass capital of India, plus a brass carrier so you can walk in with six teas like a pro. A cutting chai is half a cup because the first half is always the right amount. We don't make the rules.",
    details: ["Borosilicate-style tempered glass, brass stand", "Glasses 90 ml, set of 6", "Stand 25 cm", "Made in Firozabad, Uttar Pradesh"],
    care: "Hand wash recommended. Dry the brass stand to keep it shining.",
    names: ["Style"],
    rows: [
      ["NM-CCG-CLR", "Clear", 69900, 62],
      ["NM-CCG-AMB", "Amber", 74900, 25],
    ],
    rating: 4.3,
    reviewCount: 305,
    reviews: [
      ["Mahesh T.", 5, "Instant tapri energy", "Perfect for guests. The brass stand adds a nice feel.", "2026-04-12"],
      ["Neha D.", 3, "Glasses are thinner than I expected", "Still pretty but one cracked in a month with hot chai. Pour slowly.", "2026-08-07"],
      ["Aarav K.", 4, "Good value", "Cute and surprisingly sturdy. Handle with care.", "2026-10-14"],
    ],
    tags: ["chai", "glass", "irani cafe", "firozabad", "tea set", "gift", "tableware"],
  },

  // ───────────────────────── Kitchen ─────────────────────────
  {
    slug: "steel-tiffin-four-tier",
    name: "Steel Tiffin, Four Tier",
    category: "kitchen",
    tagline: "Stackable stainless steel dabba, built for office lunches",
    description:
      "Four tiers, one carry handle, zero leaks if you remember to clip it shut. A direct descendant of the Mumbai dabbawalas' kit, with rounded corners and thick steel that survives a thousand local trains. Dal, sabzi, rice and a roti or two, all separate and all warm.",
    details: ["304 stainless steel, silicone seals", "4 tiers, 350 ml each", "Includes carry handle and spoon", "Dishwasher safe", "Made in Mumbai, Maharashtra"],
    care: "Dishwasher safe. Remove seals before washing for best results. Avoid steel wool.",
    names: ["Size"],
    rows: [
      ["NM-TFN-3", "3 Tier", 79900, 55],
      ["NM-TFN-4", "4 Tier", 99900, 70],
      ["NM-TFN-5", "5 Tier", 124900, 12],
    ],
    rating: 4.6,
    reviewCount: 528,
    reviews: [
      ["Arjun M.", 5, "My desk lunch is back", "No leaks, no smell, keeps rice warm for hours. The clip is sturdy.", "2026-03-30"],
      ["Priya N.", 4, "Great, but the seals take some practice", "Sambhar leaked once because I didn't seat the seal. My fault.", "2026-06-21"],
      ["Harpreet S.", 5, "Bought four for my family", "Everyone fights over the bottom tier.", "2026-09-17"],
      ["Vinay C.", 2, "Dented on arrival", "Courier crushed the box. Replacement arrived after 10 days.", "2026-11-08"],
    ],
    tags: ["tiffin", "dabba", "lunch box", "steel", "office", "stackable", "kitchen"],
    featured: true,
  },
  {
    slug: "copper-water-bottle",
    name: "Copper Water Bottle",
    category: "kitchen",
    tagline: "Hammered copper, because nani said so",
    description:
      "Pure copper, hammered by hand in Moradabad. Fill it at night, drink in the morning, and enjoy the quiet satisfaction of following grandmother advice. The inside is untreated, so it takes a little love, and the outside gets a patina that only improves.",
    details: ["99.9% pure copper, hammered finish", "500 ml / 750 ml / 1 litre", "Leak-proof screw cap", "Made in Moradabad, Uttar Pradesh"],
    care: "Rinse with warm water, clean with lemon and salt monthly. Do not put hot or fizzy drinks in it. Hand wash only.",
    names: ["Capacity"],
    rows: [
      ["NM-CWB-500", "500 ml", 79900, 45],
      ["NM-CWB-750", "750 ml", 99900, 38],
      ["NM-CWB-1L", "1 litre", 119900, 0],
    ],
    rating: 4.4,
    reviewCount: 612,
    reviews: [
      ["Divya R.", 5, "Looks lovely, works well", "Water stays cool and tastes fresh. Rinsed it with lemon and it gleams.", "2026-07-08"],
      ["Sanjay B.", 3, "Cap leaks a little", "Seal is okay when upright but drips in a bag. Fine at the desk.", "2026-05-27"],
      ["Nandini V.", 5, "A conversation starter", "Colleagues keep asking where I got it.", "2026-10-30"],
    ],
    tags: ["copper", "water bottle", "ayurveda", "health", "gift", "moradabad", "kitchen"],
    compareAtPrice: 129900,
  },
  {
    slug: "cast-iron-tawa",
    name: "Cast Iron Tawa",
    category: "kitchen",
    tagline: "Pre-seasoned and ready for rotis, dosas and the occasional paratha",
    description:
      "Heavy, flat and cast in a single piece in Rajkot, this tawa takes a while to heat and then holds it. Rotis puff, dosas crisp and parathas get that spotty golden finish you can't fake. Pre-seasoned, so you can start cooking tonight.",
    details: ["Pre-seasoned cast iron", "Ø 26 cm / 30 cm, 3.5 kg / 4.4 kg", "Wooden handle, induction compatible", "Made in Rajkot, Gujarat"],
    care: "Wipe clean, dry immediately on the flame, and rub a few drops of oil. Never soak. Avoid dishwasher.",
    names: ["Size"],
    rows: [
      ["NM-TWA-26", "26 cm", 169900, 30],
      ["NM-TWA-30", "30 cm", 219900, 16],
    ],
    rating: 4.8,
    reviewCount: 241,
    reviews: [
      ["Gurpreet B.", 5, "Parathas are back in my life", "Heats evenly, gets better with every use. Proper heirloom weight.", "2026-08-24"],
      ["Isha K.", 5, "Dosas stick-free after the second week", "First two were a mess, then it seasoned beautifully.", "2026-09-30"],
      ["Rajesh P.", 4, "Heavy but worth it", "Very heavy. My wrist negotiates every time.", "2026-11-15"],
    ],
    tags: ["tawa", "cast iron", "roti", "dosa", "induction", "kitchen", "rajkot"],
  },
  {
    slug: "granite-sil-batta",
    name: "Granite Sil Batta",
    category: "kitchen",
    tagline: "A stone mortar for chutneys that a mixer will never match",
    description:
      "Hand-chiselled from a single block of granite in Salem, with a tapered pestle that rolls chutney into silk. It's slow, it's loud, and the pudina chutney it makes could start a family argument. The base is textured so spices grind rather than skid.",
    details: ["Natural granite", "Slab 30 × 20 cm, pestle 18 cm", "Weighs about 9 kg", "Made in Salem, Tamil Nadu"],
    care: "Scrub with a stiff brush and water. Avoid soap. Season with a small amount of rice and salt before first use.",
    names: ["Size"],
    rows: [
      ["NM-SLB-S", "Standard", 219900, 10],
      ["NM-SLB-L", "Large", 289900, 5],
    ],
    rating: 4.5,
    reviewCount: 33,
    reviews: [
      ["Sridevi K.", 5, "The chutney difference is real", "Texture is nothing like a mixer. Smells incredible while grinding.", "2026-09-05"],
      ["Mohan T.", 4, "Needs elbow grease", "Worth every second but you do work for it. Great for coconut chutney.", "2026-10-12"],
    ],
    tags: ["sil batta", "granite", "mortar", "chutney", "traditional", "kitchen"],
  },
  {
    slug: "steel-masala-dabba",
    name: "Steel Masala Dabba",
    category: "kitchen",
    tagline: "Seven spice katoris, one lid, the whole kitchen's mood",
    description:
      "A round steel tin with seven small bowls and a spoon, so haldi, jeera, rai, mirch and friends are all within one hand's reach. The lid is clear so you can see when the turmeric needs reordering, and the spoon actually fits the bowls. Radical stuff.",
    details: ["Stainless steel, clear acrylic lid", "Ø 20 cm, 7 katoris of 90 ml", "Includes spoon", "Made in New Delhi"],
    care: "Wipe with a damp cloth. Remove katoris and wash by hand. Dry fully before refilling.",
    names: ["Style"],
    rows: [
      ["NM-MSD-STL", "Steel", 54900, 80],
      ["NM-MSD-CPR", "Copper Finish", 69900, 35],
    ],
    rating: 4.2,
    reviewCount: 389,
    reviews: [
      ["Pooja M.", 5, "Every kitchen needs this", "Cleaner counter and no digging around for cumin. Lid seals snugly.", "2026-02-19"],
      ["Rahul G.", 3, "The lid cracked after a few months", "Everything else is solid. Lid feels flimsy for the price.", "2026-07-04"],
      ["Alka S.", 4, "Good, spoons could be better", "Spoon is small but it works.", "2026-10-21"],
    ],
    tags: ["masala dabba", "spice box", "steel", "storage", "kitchen", "indian kitchen"],
  },
  {
    slug: "sheesham-chakla-belan",
    name: "Sheesham Chakla Belan",
    category: "kitchen",
    tagline: "A rolling board and pin in one piece of wood",
    description:
      "Lathe-turned from sheesham and finished with food-safe oil, this chakla and belan pair rolls rotis with effortless roundness. The board has a slight dip so dough stays put, and the pin is tapered so you get the thin edges everyone brags about. A good one lasts decades.",
    details: ["Sheesham wood", "Board Ø 26 cm, pin 32 cm", "Food-safe oil finish", "Made in Saharanpur, Uttar Pradesh"],
    care: "Wipe dry after use. Oil lightly every month. Never soak or put in a dishwasher.",
    names: ["Finish"],
    rows: [
      ["NM-CKB-NAT", "Natural", 59900, 50],
      ["NM-CKB-DRK", "Dark Walnut", 64900, 0],
    ],
    rating: 4.6,
    reviewCount: 162,
    reviews: [
      ["Rekha D.", 5, "Perfect roti, every time", "Board doesn't warp and the pin has a lovely weight.", "2026-08-11"],
      ["Mukund R.", 4, "Smooth and sturdy", "Needed a coat of oil on arrival. Otherwise excellent.", "2026-09-27"],
    ],
    tags: ["chakla", "belan", "rolling pin", "sheesham", "roti", "kitchen", "wood"],
  },
  {
    slug: "clay-matka-with-tap",
    name: "Clay Matka with Tap",
    category: "kitchen",
    tagline: "A terracotta water pot that keeps summer at bay",
    description:
      "Thrown in Kutch from red clay and fitted with a brass tap, this matka cools water naturally through evaporation, no electricity and no guilt. The sweet earthy taste is a free extra. Place it on the counter and the whole room feels a little cooler.",
    details: ["Red clay with brass tap", "8 litre capacity, H 38 cm", "Includes stand and lid", "Made in Kutch, Gujarat"],
    care: "Soak overnight before first use and rinse weekly. Do not use soap. Keep in shade.",
    names: ["Capacity"],
    rows: [
      ["NM-MTK-5", "5 litre", 99900, 20],
      ["NM-MTK-8", "8 litre", 129900, 16],
      ["NM-MTK-12", "12 litre", 169900, 4],
    ],
    rating: 3.8,
    reviewCount: 94,
    reviews: [
      ["Hemant C.", 4, "Water is really cooler", "Noticeable difference in summer. Tap works smoothly.", "2026-05-04"],
      ["Sunita B.", 2, "Seepage at the base", "Slight leak the first week. Support said that's normal, it settles. It did, but nobody warned me.", "2026-06-15"],
      ["Alok N.", 5, "Reminds me of home", "Smells like childhood. Stand is sturdy.", "2026-07-29"],
    ],
    tags: ["matka", "clay", "water", "terracotta", "summer", "kitchen", "kutch"],
  },

  // ───────────────────────── Living ─────────────────────────
  {
    slug: "nimbu-mirchi-door-charm",
    name: "Nimbu Mirchi Door Charm",
    category: "living",
    tagline: "Seven chillies, one lemon, zero evil eyes",
    description:
      "The little string of lemon and green chillies that shops and homes hang above the door to keep the nazar away, only this one doesn't dry up and smell by Thursday. Hand-strung in Jaipur with a lacquered wooden lemon, glass-bead chillies and a brass bell that announces guests. Superstition optional, charm guaranteed.",
    details: ["Lacquered mango wood lemon, glass-bead chillies, brass bell", "Length 40 cm", "Hangs from a jute cord with hook", "Made in Jaipur, Rajasthan"],
    care: "Wipe with a dry cloth. Keep away from constant rain. Replace the cord if it frays.",
    names: ["Style"],
    rows: [
      ["NM-NMC-1", "Single", 14900, 380],
      ["NM-NMC-3", "Set of 3", 39900, 120],
      ["NM-NMC-BEL", "With Brass Bell", 24900, 64],
      ["NM-NMC-XL", "Festive XL", 49900, 0],
    ],
    rating: 4.8,
    reviewCount: 903,
    reviews: [
      ["Ananya S.", 5, "Hung it up and the shop looks complete", "Didn't expect a charm to make the entrance feel so finished. The bell is a lovely touch.", "2026-10-06"],
      ["Rohit K.", 5, "Real nazar-proofing, spiritual or not", "Hung one outside the studio. Clients keep taking photos of it.", "2026-09-14"],
      ["Fatima Q.", 4, "Great, but the chillies are bigger than expected", "Still looks charming. Wish it came with a nail.", "2026-08-30"],
      ["Gurpreet B.", 2, "Late delivery to Ludhiana", "Charm itself is great, but it came eight days after the promised date. I missed Dhanteras.", "2026-11-04"],
      ["Lakshmi V.", 5, "The one souvenir everyone asks about", "Bought three, gave two away. My cousin in Chennai wants six.", "2026-10-22"],
    ],
    tags: ["nimbu mirchi", "door charm", "nazar", "toran", "decor", "gift", "diwali", "jaipur"],
    featured: true,
  },
  {
    slug: "channapatna-toy-set",
    name: "Channapatna Toy Set",
    category: "living",
    tagline: "Lacquered wooden toys from the toy town of Karnataka",
    description:
      "A spinning top, a stacking set and a little rattle, all turned from ivory wood and coloured with vegetable dyes in Channapatna. The lacquer is warm and smooth, with a gentle sheen children love to hold. Safe to chew, hard to break, and rather pretty on a shelf for grown-ups too.",
    details: ["Ivory wood, lacquered with natural vegetable dyes", "Set of 5 pieces", "Non-toxic, suitable for 18 months and above", "Made in Channapatna, Karnataka"],
    care: "Wipe with a dry or slightly damp cloth. Do not soak. Keep away from direct sunlight.",
    names: ["Set"],
    rows: [
      ["NM-CHN-STK", "Stacker", 129900, 22],
      ["NM-CHN-TOP", "Spinning Tops", 89900, 40],
      ["NM-CHN-RTL", "Rattle Trio", 99900, 18],
    ],
    rating: 4.9,
    reviewCount: 117,
    reviews: [
      ["Aditi P.", 5, "My toddler's favourite thing", "No sharp edges, lovely colours. Survived a staircase.", "2026-09-19"],
      ["Karthik S.", 5, "Authentic and well finished", "Just like the ones I played with in Bangalore as a kid.", "2026-07-02"],
      ["Neelam J.", 4, "Wish it were bigger", "Gorgeous, but the smaller pieces are tiny. Keep them away from babies under one.", "2026-10-28"],
    ],
    tags: ["toys", "channapatna", "wooden", "kids", "gift", "baby", "handmade"],
  },
  {
    slug: "sheesham-side-table",
    name: "Sheesham Side Table",
    category: "living",
    tagline: "A brass-inlaid table that shows off solid wood joinery",
    description:
      "Carpenters in Saharanpur have been carving sheesham for generations, and it shows in the hand-cut joints and the thin brass inlay along the edge. The top is big enough for a chai tray and a book, and the tapered legs make small rooms feel bigger. Heavy, honest and ready for decades of coasters.",
    details: ["Solid sheesham, brass inlay", "45 × 45 × 55 cm", "Matt polish finish", "Assembled, ships in two boxes", "Made in Saharanpur, Uttar Pradesh"],
    care: "Dust with a soft cloth. Wipe spills quickly. Avoid hot cups straight on the surface. Wax once a year.",
    names: ["Finish"],
    rows: [
      ["NM-SST-HON", "Honey", 849900, 12],
      ["NM-SST-WAL", "Walnut", 899900, 6],
    ],
    rating: 4.6,
    reviewCount: 49,
    reviews: [
      ["Prakash N.", 5, "Looks far pricier than it was", "Joints are tight, inlay is clean. It anchors our reading corner.", "2026-08-08"],
      ["Sumi A.", 3, "Colour is much darker than photographed", "Solid table but the walnut is nearly black in my living room. Not what I imagined.", "2026-10-05"],
      ["Jaspreet K.", 5, "Heavy in the right way", "Doesn't wobble. Packed carefully.", "2026-09-26"],
    ],
    tags: ["side table", "sheesham", "wood", "furniture", "brass inlay", "living room"],
  },
  {
    slug: "cotton-dhurrie-rug",
    name: "Cotton Dhurrie Rug",
    category: "living",
    tagline: "Flat-woven on a pit loom, in stripes that mean it",
    description:
      "Woven by hand in Panipat on a traditional pit loom, a dhurrie is flat, light and reversible, which is exactly why it's the rug everyone's grandmother had. Bold stripes in cotton that softens with every wash. Comes in many sizes and colours because we couldn't pick favourites.",
    details: ["100% cotton, hand-woven", "Reversible, flat weave", "Sizes: 2×3 ft to 6×9 ft", "Machine washable in cold water", "Made in Panipat, Haryana"],
    care: "Shake or vacuum without a beater bar. Wash cold on a gentle cycle and dry flat in the shade.",
    names: ["Colour", "Size"],
    rows: [
      ["NM-DHR-IND-2", "Indigo Stripe", "2 × 3 ft", 69900, 25],
      ["NM-DHR-IND-4", "Indigo Stripe", "4 × 6 ft", 189900, 14],
      ["NM-DHR-IND-6", "Indigo Stripe", "6 × 9 ft", 459900, 5],
      ["NM-DHR-MUS-2", "Mustard Stripe", "2 × 3 ft", 69900, 31],
      ["NM-DHR-MUS-4", "Mustard Stripe", "4 × 6 ft", 189900, 0],
      ["NM-DHR-MUS-6", "Mustard Stripe", "6 × 9 ft", 459900, 3],
      ["NM-DHR-RED-2", "Terracotta Red", "2 × 3 ft", 69900, 19],
      ["NM-DHR-RED-4", "Terracotta Red", "4 × 6 ft", 189900, 8],
      ["NM-DHR-RED-6", "Terracotta Red", "6 × 9 ft", 459900, 0],
      ["NM-DHR-GRY-2", "Charcoal", "2 × 3 ft", 69900, 12],
      ["NM-DHR-GRY-4", "Charcoal", "4 × 6 ft", 189900, 9],
      ["NM-DHR-GRY-6", "Charcoal", "6 × 9 ft", 459900, 2],
    ],
    rating: 4.0,
    reviewCount: 266,
    reviews: [
      ["Meenal D.", 5, "Brightened up the whole room", "Soft underfoot and the stripes are crisp. Washed it twice already, no shrink.", "2026-06-24"],
      ["Tushar B.", 3, "Corners curl a little", "Good for the price, needs a rug pad to lie flat. Colour is slightly more muted than the photo.", "2026-08-13"],
      ["Rima C.", 4, "Great in the bedroom", "Easy to clean. Smell airs out in a day.", "2026-10-02"],
    ],
    tags: ["dhurrie", "rug", "cotton", "panipat", "handwoven", "washable", "living room"],
  },
  {
    slug: "kantha-throw",
    name: "Kantha Throw",
    category: "living",
    tagline: "Running-stitch quilting, one stitch at a time in Bengal",
    description:
      "Women in Bolpur hand-stitch layers of old cotton saris into these throws, with rows of tiny running stitches that give each one a ripple like water. No two are alike, and the cotton is as soft as something you've owned for years. Drape it over the sofa and the whole room warms up.",
    details: ["Recycled cotton saris, hand-stitched", "150 × 200 cm", "Reversible", "Machine washable, gentle", "Made in Bolpur, West Bengal"],
    care: "Wash cold and gently, dry in the shade. Expect a little colour variation with each wash.",
    names: ["Colour"],
    rows: [
      ["NM-KNT-IND", "Indigo", 349900, 9],
      ["NM-KNT-RUS", "Rust", 349900, 7],
      ["NM-KNT-SAG", "Sage", 349900, 5],
    ],
    rating: 4.7,
    reviewCount: 82,
    reviews: [
      ["Shreya B.", 5, "Made with so much care", "You can see every stitch. I use it daily and love it.", "2026-10-15"],
      ["Rohan M.", 5, "Perfect gift", "Mum cried. In a good way.", "2026-11-01"],
    ],
    tags: ["kantha", "throw", "quilt", "bengal", "handmade", "recycled", "living room"],
    isNew: true,
  },
  {
    slug: "sanganer-cushion-covers",
    name: "Sanganer Cushion Covers",
    category: "living",
    tagline: "Hand-printed florals in pairs, 40 cm square",
    description:
      "Printed in Sanganer with fine carved blocks, which is why the flowers have that slightly wandering, thoroughly charming look. Cotton canvas that holds its shape and a hidden zip so the cover can go in the wash. Cushion inserts sold separately, but you probably have some lurking.",
    details: ["100% cotton canvas, block-printed", "40 × 40 cm, set of 2", "Hidden zip closure", "Made in Sanganer, Rajasthan"],
    care: "Machine wash cold, gentle cycle. Dry in shade. Iron on reverse.",
    names: ["Print"],
    rows: [
      ["NM-SNG-MRG", "Marigold", 89900, 44],
      ["NM-SNG-LOT", "Lotus Pink", 89900, 36],
      ["NM-SNG-PAI", "Paisley Blue", 89900, 27],
    ],
    rating: 4.5,
    reviewCount: 134,
    reviews: [
      ["Ishita G.", 5, "Jaipur on my sofa", "Colours are warm and not too loud. Zips are smooth.", "2026-08-21"],
      ["Mandeep S.", 3, "Pink is more orange in person", "Pattern is lovely but the Lotus Pink looks orange-ish compared to the photo.", "2026-09-10"],
      ["Aparna R.", 4, "Nice fabric", "Holding up after three washes.", "2026-11-12"],
    ],
    tags: ["cushion", "block print", "sanganer", "cotton", "home decor", "living room"],
    compareAtPrice: 109900,
  },
  {
    slug: "jhoola-swing-chair",
    name: "Jhoola Swing Chair",
    category: "living",
    tagline: "A teak swing on brass chains for the corner of your living room",
    description:
      "A proper wooden jhoola, the kind that used to live in courtyards and still deserves a place at home. Teak seat with a carved backrest and brass chains that creak just enough to feel old. Hang it from a beam or the included steel mount. Mind the ceiling.",
    details: ["Teak wood, brass chains and hooks", "Seat 120 × 55 cm, chain drop 1.5 m", "Holds up to 250 kg", "Steel ceiling mount included", "Made in Jodhpur, Rajasthan"],
    care: "Dust with a dry cloth. Oil the chains seasonally. Keep out of rain.",
    names: ["Finish"],
    rows: [
      ["NM-JHL-TEA", "Natural Teak", 3800000, 2],
      ["NM-JHL-WAL", "Dark Walnut", 3800000, 1],
    ],
    rating: 0,
    reviewCount: 0,
    reviews: [],
    tags: ["jhoola", "swing", "teak", "furniture", "brass", "statement", "living room"],
    isNew: true,
  },
  {
    slug: "madhubani-wall-plates",
    name: "Madhubani Wall Plates",
    category: "living",
    tagline: "Three hand-painted plates from Mithila for the empty wall",
    description:
      "Painted in Madhubani by artists who use fine bamboo nibs and natural pigments, with peacocks, fish and a sun that looks very pleased with itself. Each plate is signed on the back and no two are identical. Hangs from a small brass hook, and arrives with a short note on what the motifs mean.",
    details: ["Wood plates, hand-painted in acrylics and natural pigments", "Set of 3, Ø 20 cm each", "Brass hooks included", "Made in Madhubani, Bihar"],
    care: "Dust with a soft cloth. Do not wash or wipe with water. Keep out of direct sunlight.",
    names: ["Motif"],
    rows: [
      ["NM-MDB-PEA", "Peacock", 229900, 0],
      ["NM-MDB-FSH", "Fish & Sun", 229900, 0],
    ],
    rating: 4.9,
    reviewCount: 41,
    reviews: [
      ["Madhavi L.", 5, "Looks like it came from a gallery", "Each one is different and the painting is delicate. Wall looks done.", "2026-07-18"],
      ["Kunal D.", 5, "Fine work", "The artist's signature on the back is a lovely touch.", "2026-09-02"],
    ],
    tags: ["madhubani", "wall art", "plates", "folk art", "bihar", "decor", "gift"],
  },

  // ───────────────────────── Bed & Bath ─────────────────────────
  {
    slug: "bagru-bedsheet-set",
    name: "Bagru Bedsheet Set",
    category: "bed-bath",
    tagline: "Block-printed cotton, a double sheet and two pillow covers",
    description:
      "Bagru printers stamp each metre of cotton by hand, one block at a time, then dry it in the Rajasthan sun for a day. The result is a bedsheet with a pattern that looks slightly different at every repeat, and gets softer with every wash. Natural dyes mean the colours mellow rather than fade.",
    details: ["100% cotton, 180 TC, natural dyes", "Set: 1 flat sheet + 2 pillow covers", "Sizes: Single, Double, King", "Hand block-printed", "Made in Bagru, Rajasthan"],
    care: "Wash separately in cold water the first two or three times. Dry in shade. Colours will soften naturally.",
    names: ["Colour", "Size"],
    rows: [
      ["NM-BGS-IND-S", "Indigo", "Single", 149900, 14],
      ["NM-BGS-IND-D", "Indigo", "Double", 219900, 25],
      ["NM-BGS-IND-K", "Indigo", "King", 259900, 11],
      ["NM-BGS-MAD-S", "Madder Red", "Single", 149900, 9],
      ["NM-BGS-MAD-D", "Madder Red", "Double", 219900, 18],
      ["NM-BGS-MAD-K", "Madder Red", "King", 259900, 0],
      ["NM-BGS-BLK-S", "Black & Ochre", "Single", 149900, 6],
      ["NM-BGS-BLK-D", "Black & Ochre", "Double", 219900, 13],
      ["NM-BGS-BLK-K", "Black & Ochre", "King", 259900, 4],
    ],
    rating: 3.9,
    reviewCount: 374,
    reviews: [
      ["Ananya S.", 5, "My bed has a personality now", "Soft after the first wash and the print is gorgeous. Block alignment is wonderfully imperfect.", "2026-07-16"],
      ["Rohit K.", 2, "Colour looked nothing like the photo", "The Madder Red is closer to brown. Pretty enough, but I ordered red. Returns took ages.", "2026-09-08"],
      ["Fatima Q.", 4, "Soft, but wrinkles", "Cotton wrinkles, which I knew. Ironing needed.", "2026-10-19"],
      ["Gurpreet B.", 3, "Dye ran in the first wash", "Whitened everything else in the machine with a blue tint. Washed alone after and it's fine.", "2026-06-30"],
    ],
    tags: ["bedsheet", "block print", "bagru", "cotton", "natural dye", "bedroom", "gift"],
    featured: true,
  },
  {
    slug: "jaipuri-razai",
    name: "Jaipuri Razai",
    category: "bed-bath",
    tagline: "The feather-light cotton quilt that Jaipur winters swear by",
    description:
      "Filled with fine cotton and hand-quilted with long running stitches, a Jaipuri razai weighs almost nothing and keeps you warm anyway. Sanganer print on top, plain muslin underneath. A genuine winter essential, from the city that has figured out how to look pretty doing it.",
    details: ["Cotton cover with cotton fill", "Double: 210 × 240 cm, Single: 150 × 220 cm", "Weighs 1.2 kg", "Machine washable, gentle", "Made in Jaipur, Rajasthan"],
    care: "Machine wash cold, gentle. Dry flat in the shade. Fluff by hand once dry.",
    names: ["Size"],
    rows: [
      ["NM-RZI-S", "Single", 129900, 28],
      ["NM-RZI-D", "Double", 189900, 21],
    ],
    rating: 4.7,
    reviewCount: 296,
    reviews: [
      ["Lakshmi V.", 5, "Light and warm, unbelievably", "Chennai winters don't need much, but this was perfect for Delhi in January.", "2026-02-03"],
      ["Aman J.", 5, "Washes easily", "Dries quickly in the sun and stays fluffy.", "2026-03-17"],
      ["Bindu T.", 3, "Delivered to Guwahati 11 days late", "Quilt is lovely but the delay was frustrating, no updates from the courier.", "2026-11-09"],
    ],
    tags: ["razai", "quilt", "jaipur", "cotton", "winter", "bedroom", "sale"],
    compareAtPrice: 239900,
  },
  {
    slug: "khadi-bath-towels",
    name: "Khadi Bath Towels",
    category: "bed-bath",
    tagline: "Hand-spun, hand-woven, quick-drying, and a little scratchy at first",
    description:
      "Khadi is the cloth that built an argument for a whole country, and it makes a fine towel too. Spun by hand and woven in Bihar, it's lighter than terry and dries in an hour of sun. Breaks in over a few washes, then goes soft as a favourite shirt.",
    details: ["100% hand-spun khadi cotton", "70 × 140 cm, 280 GSM", "Set of 2", "Made in Bhagalpur, Bihar"],
    care: "Wash with like colours in cold water. Line dry. Will soften after 3–4 washes.",
    names: ["Colour"],
    rows: [
      ["NM-KHT-NAT", "Natural", 109900, 33],
      ["NM-KHT-IND", "Indigo", 119900, 22],
      ["NM-KHT-STR", "Striped", 119900, 8],
    ],
    rating: 4.2,
    reviewCount: 59,
    reviews: [
      ["Sudhir N.", 4, "Takes a few washes", "Rough at first, now gently absorbent. Dries instantly.", "2026-08-04"],
      ["Aarti P.", 5, "Perfect for travel", "Light and compact. Dries on the balcony in no time.", "2026-09-23"],
    ],
    tags: ["khadi", "towels", "bath", "cotton", "handwoven", "bathroom", "sustainable"],
  },
  {
    slug: "ikat-pillowcases",
    name: "Ikat Pillowcases",
    category: "bed-bath",
    tagline: "Pochampally weave in a set of two",
    description:
      "Tie-dyed before weaving, which is the clever bit about ikat: the pattern is set into the thread, so the edges blur ever so slightly. Woven on handlooms in Pochampally, Telangana, in a cotton that sleeps cool. Pairs well with just about anything except boring bedding.",
    details: ["100% cotton ikat weave", "Set of 2, 50 × 76 cm", "Envelope closure", "Made in Pochampally, Telangana"],
    care: "Machine wash cold, tumble dry low. Iron on medium.",
    names: ["Colour"],
    rows: [
      ["NM-IKT-RED", "Red & Ivory", 74900, 0],
      ["NM-IKT-BLU", "Blue & White", 74900, 0],
    ],
    rating: 4.4,
    reviewCount: 71,
    reviews: [
      ["Sravani R.", 5, "Made my bed look so grown-up", "Pattern is crisp, cotton is cool. Ordered two sets.", "2026-06-12"],
      ["Chetan K.", 4, "Nice but a little stiff", "Softens after a wash.", "2026-08-29"],
    ],
    tags: ["ikat", "pillowcase", "pochampally", "cotton", "handloom", "bedroom"],
  },
  {
    slug: "kansa-foot-massager",
    name: "Kansa Foot Massager",
    category: "bed-bath",
    tagline: "A bell-metal bowl, a bit of ghee, ten minutes of nonsense-free calm",
    description:
      "Called a kansa vati, this bowl is made for the traditional Ayurvedic foot massage, or pada abhyanga. A little warm ghee on the soles, a steady circular rub with the cool rim, and your whole day sheds its weight. It's also, delightfully, a very pretty bowl.",
    details: ["Kansa (bell metal)", "Ø 10 cm, 220 g", "Hand-polished", "Made in Thrissur, Kerala"],
    care: "Wash with soap and water, dry well. Clean with lemon and ash to restore shine.",
    names: ["Size"],
    rows: [
      ["NM-KFM-S", "Standard", 119900, 0],
      ["NM-KFM-L", "Large", 149900, 0],
    ],
    rating: 4.5,
    reviewCount: 38,
    reviews: [
      ["Revathi M.", 5, "Instantly relaxing", "Using it every night. Sleep has improved. Or I've convinced myself, which also works.", "2026-09-11"],
      ["Deepak S.", 4, "Beautiful, but pricey", "Good finish and weight. Worth it if you will use it.", "2026-10-07"],
    ],
    tags: ["kansa", "foot massage", "ayurveda", "wellness", "bell metal", "bath", "gift"],
  },
  {
    slug: "coir-bath-mat",
    name: "Coir Bath Mat",
    category: "bed-bath",
    tagline: "Kerala coconut fibre, woven for the bathroom floor",
    description:
      "Woven in Alleppey from coconut husk fibre, a bath mat that dries fast and scrubs your feet a bit on the way. Rubber-free backing means it won't mark tiles. Slightly scratchy, delightfully springy, and entirely biodegradable when its life finally ends.",
    details: ["Natural coir with latex backing", "40 × 60 cm / 50 × 80 cm", "Quick-drying", "Made in Alleppey, Kerala"],
    care: "Shake out and air dry. Brush clean with a stiff bristle. Do not machine wash.",
    names: ["Size"],
    rows: [
      ["NM-CBM-M", "40 × 60 cm", 34900, 90],
      ["NM-CBM-L", "50 × 80 cm", 49900, 41],
    ],
    rating: 3.4,
    reviewCount: 151,
    reviews: [
      ["Vineeth P.", 4, "Does the job", "Dries fast and doesn't skid. A little scratchy but you get used to it.", "2026-05-22"],
      ["Rahila A.", 2, "Shed fibres everywhere", "Left coir bits on my bathroom floor for two weeks. Settled eventually, but annoying.", "2026-07-10"],
      ["Kishore G.", 3, "Okay for the price", "Smaller than I expected from the dimensions.", "2026-09-15"],
    ],
    tags: ["coir", "bath mat", "kerala", "natural", "eco friendly", "bathroom"],
    compareAtPrice: 44900,
  },

  // ───────────────────────── Lighting ─────────────────────────
  {
    slug: "jaali-table-lamp",
    name: "Jaali Table Lamp",
    category: "lighting",
    tagline: "A brass lamp that throws lace across the wall",
    description:
      "Hand-pierced in Moradabad with a traditional jaali pattern, this lamp turns a bare wall into a late-afternoon Mughal courtyard. Warm brass on the outside, a bright interior so the light does the pretty work. Cord comes with a switch, because we respect your time.",
    details: ["Hand-pierced brass, Ø 18 cm, H 32 cm", "E27 holder, bulb not included", "1.8 m fabric cord with in-line switch", "Made in Moradabad, Uttar Pradesh"],
    care: "Wipe with a dry cloth. Polish with a lemon and salt paste occasionally.",
    names: ["Finish"],
    rows: [
      ["NM-JAL-ANT", "Antique Brass", 289900, 17],
      ["NM-JAL-POL", "Polished Brass", 299900, 10],
      ["NM-JAL-BLK", "Black & Brass", 319900, 5],
    ],
    rating: 4.6,
    reviewCount: 187,
    reviews: [
      ["Sanya V.", 5, "The shadows on my wall!", "Warm, intricate and quiet. Looks like a work of art when lit.", "2026-09-06"],
      ["Prateek L.", 4, "Beautiful, needs a warm bulb", "Use a 2200K bulb for the best effect. LED white loses the magic.", "2026-10-11"],
      ["Gayatri D.", 3, "Antique finish uneven", "Looks handmade, which is great, but one patch looks blotchy.", "2026-08-15"],
    ],
    tags: ["jaali", "lamp", "brass", "moradabad", "table lamp", "mughal", "lighting"],
    featured: true,
  },
  {
    slug: "terracotta-diya-set",
    name: "Terracotta Diya Set",
    category: "lighting",
    tagline: "Twenty-four hand-painted clay diyas for Diwali and for Tuesdays",
    description:
      "Pressed and painted by potters in Jaipur, these little clay lamps burn cleanly with a cotton wick and a spoon of oil. Gold and red patterns make them look good unlit too. Enough for the front door, the stairs, the balcony, and a small argument about whose turn it is to light them.",
    details: ["Terracotta, hand-painted", "Set of 24, Ø 6 cm", "Cotton wicks included (30)", "Made in Jaipur, Rajasthan"],
    care: "Soak in water for an hour before using. Wipe clean after burning. Store in a dry place.",
    names: ["Style"],
    rows: [
      ["NM-DYA-GLD", "Gold Rim", 29900, 150],
      ["NM-DYA-RED", "Red & Gold", 32900, 95],
      ["NM-DYA-PLN", "Plain Natural", 19900, 220],
    ],
    rating: 4.3,
    reviewCount: 540,
    reviews: [
      ["Sunaina R.", 5, "Diwali sorted", "Beautiful, lit evenly. Ordered a second set.", "2026-10-27"],
      ["Pankaj H.", 4, "Great value", "Two had hairline cracks but the rest are lovely.", "2026-10-30"],
      ["Chandni M.", 2, "Arrived after Diwali", "Delivered five days after the festival. Nice diyas, wrong timing.", "2026-11-14"],
    ],
    tags: ["diya", "diwali", "terracotta", "festive", "oil lamp", "decor", "lighting"],
  },
  {
    slug: "brass-peacock-diya",
    name: "Brass Peacock Diya",
    category: "lighting",
    tagline: "A single-wick lamp with a peacock tail for a flame",
    description:
      "Cast in Moradabad using the old lost-wax method, then hand-finished until the peacock's tail gleams. Meant for the puja corner but dignified enough to live on a bookshelf. Light it with ghee or oil, and let the flame do the best bit.",
    details: ["Cast brass", "H 20 cm, weighs 480 g", "Single wick, 30 ml oil capacity", "Made in Moradabad, Uttar Pradesh"],
    care: "Clean wax or oil residue with a warm cloth. Polish with tamarind or lemon.",
    names: ["Size"],
    rows: [
      ["NM-PCK-S", "Small", 99900, 35],
      ["NM-PCK-L", "Large", 169900, 12],
    ],
    rating: 4.8,
    reviewCount: 76,
    reviews: [
      ["Madhuri K.", 5, "Gorgeous detailing", "Even the feathers have little eyes. Puja corner feels complete.", "2026-10-03"],
      ["Venkat R.", 5, "Heirloom quality", "Heavy and solid. Giving one to my brother.", "2026-09-28"],
    ],
    tags: ["diya", "brass", "peacock", "puja", "lighting", "gift", "moradabad"],
  },
  {
    slug: "punched-tin-lantern",
    name: "Punched Tin Lantern",
    category: "lighting",
    tagline: "A hand-punched lantern that scatters stars on the ceiling",
    description:
      "Rajasthani tinsmiths punch these patterns with tiny steel awls, one hole at a time, so the light spills out in constellations. Use with a tealight indoors or an LED candle out on the balcony. A hook on top lets you hang it from a beam, a branch or a nail you've been meaning to put in.",
    details: ["Iron with tin finish", "Ø 15 cm, H 28 cm", "Fits tealight or LED candle", "Made in Jaipur, Rajasthan"],
    care: "Wipe with a dry cloth. Keep out of the rain to avoid rust.",
    names: ["Colour"],
    rows: [
      ["NM-LNT-SLV", "Silver", 74900, 48],
      ["NM-LNT-BLK", "Black", 79900, 30],
      ["NM-LNT-RED", "Red", 79900, 14],
    ],
    rating: 4.4,
    reviewCount: 212,
    reviews: [
      ["Pallavi S.", 5, "Lovely patterns on the ceiling", "Looks stunning at night on the terrace.", "2026-08-09"],
      ["Rajiv A.", 4, "Sturdy, small sharp edges", "Wiped away a rough edge. Otherwise good.", "2026-09-18"],
      ["Jyoti N.", 3, "Paint chipped at the hook", "Beautiful, but the hook's black coating flaked a bit.", "2026-10-25"],
    ],
    tags: ["lantern", "tin", "rajasthan", "festive", "balcony", "lighting", "decor"],
  },
  {
    slug: "bamboo-cane-pendant",
    name: "Bamboo Cane Pendant",
    category: "lighting",
    tagline: "A woven dome shade from Assam's cane artisans",
    description:
      "Split bamboo and cane woven by hand in Guwahati into a loose, airy dome that throws soft, patterned light over a dining table. Light, quiet and a proper statement. Hang it low over a table or high in a stairwell, and watch the room go glowy.",
    details: ["Bamboo and cane weave", "Ø 45 cm, H 30 cm", "E27 holder, 1.5 m cord, ceiling canopy", "Made in Guwahati, Assam"],
    care: "Dust with a soft brush. Keep dry. Do not use with bulbs over 15W LED.",
    names: ["Size"],
    rows: [
      ["NM-BCP-M", "Medium (45 cm)", 349900, 7],
      ["NM-BCP-L", "Large (60 cm)", 459900, 3],
    ],
    rating: 0,
    reviewCount: 0,
    reviews: [],
    tags: ["pendant", "bamboo", "cane", "assam", "dining", "handwoven", "lighting"],
    isNew: true,
  },
  {
    slug: "kutch-tealight-holders",
    name: "Kutch Tealight Holders",
    category: "lighting",
    tagline: "Mirror-work glass holders, stitched in the desert",
    description:
      "Women in Kutch embroider tiny mirrors onto cotton wraps and slip them around glass holders, so every tealight multiplies itself a dozen times. Colourful, a bit chaotic, and exactly what you want on a dark balcony. Set of four, because odd numbers are for people with fewer friends.",
    details: ["Glass holders with mirror-work embroidered covers", "Set of 4, Ø 7 cm, H 8 cm", "Tealights not included", "Made in Bhuj, Gujarat"],
    care: "Spot clean covers only. Remove the glass before washing the cover by hand.",
    names: ["Colour"],
    rows: [
      ["NM-KTH-MUL", "Multicolour", 59900, 38],
      ["NM-KTH-PNK", "Pink & Orange", 59900, 24],
    ],
    rating: 4.6,
    reviewCount: 98,
    reviews: [
      ["Hetal P.", 5, "A little sparkle on every shelf", "Colours are vivid and the mirror-work catches every flame.", "2026-09-21"],
      ["Samar B.", 4, "Beautiful, slightly delicate", "Careful with the embroidery near flame.", "2026-10-17"],
    ],
    tags: ["tealight", "kutch", "mirror work", "embroidery", "diwali", "lighting", "gift"],
  },

  // ───────────────────────── Outdoor ─────────────────────────
  {
    slug: "painted-terracotta-planters",
    name: "Painted Terracotta Planters",
    category: "outdoor",
    tagline: "A trio of hand-painted pots for tulsi, curry leaf and mood",
    description:
      "Red clay planters in three nesting sizes, painted by hand with white geometric motifs and fired in Jaipur. The porous clay lets roots breathe, which is why your tulsi will thank you. Drainage hole included and tray not, because you can find a saucer.",
    details: ["Terracotta with hand-painted finish", "Set of 3: 12, 16 and 20 cm", "Drainage holes", "Made in Jaipur, Rajasthan"],
    care: "Soak before planting. Move indoors during heavy frost. Painted surface can fade under direct sun over time.",
    names: ["Pattern"],
    rows: [
      ["NM-TRP-DOT", "Dots", 89900, 40],
      ["NM-TRP-ZIG", "Zigzag", 89900, 26],
      ["NM-TRP-LEF", "Leaf", 94900, 11],
    ],
    rating: 4.5,
    reviewCount: 233,
    reviews: [
      ["Mahima S.", 5, "Tulsi is thriving", "Pretty and sturdy. Hand-painting is delightfully uneven.", "2026-06-18"],
      ["Sachin L.", 4, "Good, one had a chip", "Chip was small, I put it on the back.", "2026-07-25"],
      ["Brinda C.", 3, "Painted layer faded after two months of sun", "Still nice but the paint thinned on my balcony.", "2026-11-02"],
    ],
    tags: ["planter", "terracotta", "garden", "balcony", "tulsi", "painted", "outdoor"],
  },
  {
    slug: "copper-lota-watering-can",
    name: "Copper Lota Watering Can",
    category: "outdoor",
    tagline: "A lota with a long spout, for plants and ceremonies",
    description:
      "A traditional lota reimagined with a long thin spout so you can water the tulsi without drowning it. Hammered copper from Moradabad that turns a warm brown outdoors. Holds just enough for a balcony, so you do stroll across to the tap more than once.",
    details: ["Hammered copper", "1.5 litre, H 22 cm", "Long spout, riveted handle", "Made in Moradabad, Uttar Pradesh"],
    care: "Rinse after use. Clean with lemon and salt to bring back the shine, or let it age naturally.",
    names: ["Finish"],
    rows: [
      ["NM-CLW-NAT", "Natural Copper", 129900, 25],
      ["NM-CLW-ANT", "Antique", 139900, 13],
    ],
    rating: 4.7,
    reviewCount: 47,
    reviews: [
      ["Usha R.", 5, "Beautiful and practical", "Spout is the perfect length. Looks lovely next to the plants.", "2026-08-05"],
      ["Dev M.", 4, "A bit heavy when full", "Fine for small balconies.", "2026-09-30"],
    ],
    tags: ["watering can", "lota", "copper", "garden", "balcony", "moradabad", "outdoor"],
  },
  {
    slug: "cane-balcony-chair-pair",
    name: "Cane Balcony Chair Pair",
    category: "outdoor",
    tagline: "Two woven cane chairs for the corner with the best light",
    description:
      "Rattan and cane woven over a steel frame in Kerala, light enough to carry and sturdy enough for a long chai conversation. The curved back is a lot more comfortable than it looks. Comes as a pair, because nobody sits on a balcony alone for long.",
    details: ["Cane weave on powder-coated steel frame", "Each: 52 × 58 × 80 cm", "Weighs 4 kg each", "Fully assembled", "Made in Kozhikode, Kerala"],
    care: "Wipe with a damp cloth. Keep under cover during monsoon. Dry fully before storing.",
    names: ["Colour"],
    rows: [
      ["NM-CBC-NAT", "Natural Cane", 689900, 8],
      ["NM-CBC-BLK", "Black Frame", 729900, 5],
    ],
    rating: 3.8,
    reviewCount: 66,
    reviews: [
      ["Neha D.", 5, "Looks like a magazine shoot", "Comfortable and pretty. Perfect for the balcony.", "2026-09-07"],
      ["Siddharth T.", 3, "Not fully weatherproof", "Edges started fraying after monsoon. Keep indoors in the rain.", "2026-11-06"],
      ["Rhea P.", 4, "Beautiful, slightly smaller than expected", "Works for two adults, just about.", "2026-10-13"],
    ],
    tags: ["chair", "cane", "balcony", "furniture", "outdoor", "kerala", "sale"],
    compareAtPrice: 849900,
  },
  {
    slug: "clay-bird-feeder",
    name: "Clay Bird Feeder",
    category: "outdoor",
    tagline: "A hanging terracotta tray for sparrows, bulbuls and the odd squirrel",
    description:
      "Made in Khurja from red clay and glazed inside so grain stays dry, with a rope for hanging from a branch or balcony hook. Fill it with millet or rice and the neighbourhood will notice within a week. Sparrows are blunt reviewers.",
    details: ["Glazed terracotta, jute rope", "Ø 22 cm, H 8 cm", "Hang or place on a ledge", "Made in Khurja, Uttar Pradesh"],
    care: "Empty and scrub weekly. Rinse with plain water. Refill with fresh grain.",
    names: ["Style"],
    rows: [
      ["NM-BFD-PLN", "Plain", 24900, 70],
      ["NM-BFD-PNT", "Painted", 29900, 45],
    ],
    rating: 0,
    reviewCount: 0,
    reviews: [],
    tags: ["bird feeder", "terracotta", "garden", "balcony", "wildlife", "khurja", "outdoor"],
    isNew: true,
  },
  {
    slug: "dhokra-wind-chime",
    name: "Dhokra Wind Chime",
    category: "outdoor",
    tagline: "Bell-metal chimes cast in Bastar by the lost-wax method",
    description:
      "Dhokra artists in Bastar cast every figure by hand: wax threads wrapped around a clay core, then melted away to leave brass and bell metal behind. The elephants, fish and little birds ring with a low, distant tone. Hang it somewhere the wind can get at it.",
    details: ["Dhokra bell-metal casting", "L 60 cm, 6 chimes", "Brass chain and jute cord", "Made in Bastar, Chhattisgarh"],
    care: "Wipe with a dry cloth. Bring indoors during storms. Dhokra patina is natural.",
    names: ["Design"],
    rows: [
      ["NM-DKR-ELE", "Elephants", 149900, 0],
      ["NM-DKR-FSH", "Fish & Birds", 149900, 0],
    ],
    rating: 0,
    reviewCount: 0,
    reviews: [],
    tags: ["wind chime", "dhokra", "bell metal", "bastar", "tribal art", "outdoor", "gift"],
    isNew: true,
  },
]

export const products: Product[] = specs.map(product)
