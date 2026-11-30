import { z } from "zod"
import { INDIAN_STATES } from "@/data/india"

/** Zod schemas shared by server functions and the REST API. */

export const addressInput = z.object({
  fullName: z.string().trim().min(1, "Enter a full name").max(120),
  line1: z.string().trim().min(1, "Enter a house number and street").max(200),
  line2: z.string().trim().max(200).nullish(),
  city: z.string().trim().min(1, "Enter a city").max(120),
  region: z.string().trim().refine((v) => (INDIAN_STATES as readonly string[]).includes(v), "Choose a state or union territory"),
  postalCode: z.string().trim().regex(/^[1-9][0-9]{5}$/, "Enter a 6-digit PIN code"),
  country: z.string().trim().toUpperCase().default("IN").refine((v) => v === "IN", "We only deliver within India for now"),
  phone: z
    .string()
    .trim()
    .transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+91|0)/, ""))
    .refine((v) => v === "" || /^[6-9][0-9]{9}$/.test(v), "Enter a 10-digit mobile number")
    .nullish(),
})
export type AddressInput = z.infer<typeof addressInput>

export const cardInput = z.object({
  number: z.string().min(8).max(32),
  expMonth: z.number().int().min(1).max(12),
  expYear: z.number().int().min(0).max(2100),
  cvc: z.string().min(3).max(4),
  save: z.boolean().optional(),
})

export const cardPayment = z.union([
  z.object({ type: z.literal("card"), card: cardInput }),
  z.object({ type: z.literal("card"), paymentMethodId: z.string().min(1) }),
])

export const razorpayProof = z.object({
  orderId: z.string().min(1).max(64),
  paymentId: z.string().min(1).max(64),
  signature: z.string().min(1).max(256),
})

export const paymentInput = z.union([
  z.object({ type: z.literal("card"), card: cardInput }),
  z.object({ type: z.literal("card"), paymentMethodId: z.string().min(1) }),
  z.object({ type: z.literal("wallet") }),
  z.object({ type: z.literal("razorpay"), razorpay: razorpayProof }),
])
export type PaymentInput = z.infer<typeof paymentInput>

export const shippingMethodInput = z.enum(["standard", "express"])

export const checkoutInput = z.object({
  address: z.union([
    z.object({ addressId: z.string().min(1) }),
    z.object({ address: addressInput, save: z.boolean().optional() }),
  ]),
  shippingMethod: shippingMethodInput,
  payment: paymentInput,
})
export type CheckoutInput = z.infer<typeof checkoutInput>

export const signUpInput = z.object({
  name: z.string().trim().min(1, "Enter your name").max(120),
  email: z.string().trim().email("Enter a valid email address").max(254),
  password: z.string().min(8, "Your password must be at least 8 characters").max(200),
})

export const signInInput = z.object({
  email: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(200),
})

export const categorySlug = z.enum(["tableware", "kitchen", "living", "bed-bath", "lighting", "outdoor"])
export const sortKey = z.enum(["featured", "price-asc", "price-desc", "rating", "new"])

/** Product search input (server function form). */
export const productSearchInput = z.object({
  q: z.string().max(200).optional(),
  category: categorySlug.optional(),
  sort: sortKey.optional(),
  maxPrice: z.number().int().positive().optional(),
  inStock: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
})

export const skuQty = z.object({
  sku: z.string().min(1).max(80),
  qty: z.number().int().min(1).max(20).default(1),
})

export const topUpInput = z.object({
  /** Paise, ₹100 to ₹50,000. */
  amount: z.number().int().min(10000).max(5000000),
  payment: cardPayment,
})

export const refundRequestInput = z.object({
  sku: z.string().min(1),
  reason: z.string().trim().min(3).max(1000),
})

export const agentLimitsInput = z.object({
  perOrderLimit: z.number().int().min(0).nullable().optional(),
  monthlyLimit: z.number().int().min(0).nullable().optional(),
  enabled: z.boolean().optional(),
})
