export const GST_RATE = 0.18
export const FREE_SHIPPING_THRESHOLD = 149_900

export type ShippingMethodId = "standard" | "express"

export const SHIPPING_METHODS: Record<
  ShippingMethodId,
  { id: ShippingMethodId; label: string; description: string }
> = {
  standard: {
    id: "standard",
    label: "Standard delivery",
    description: "4 to 7 working days. Free on orders of ₹1,499 or more.",
  },
  express: {
    id: "express",
    label: "Express delivery",
    description: "1 to 3 working days in metro cities.",
  },
}

export const STANDARD_SHIPPING = 9_900
export const EXPRESS_SHIPPING = 24_900

export function shippingCost(method: ShippingMethodId, subtotal: number) {
  if (method === "express") return EXPRESS_SHIPPING
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING
}

export const taxFor = (subtotal: number) => Math.round(subtotal - subtotal / (1 + GST_RATE))

export function formatMoney(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: paise % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(paise / 100)
}
