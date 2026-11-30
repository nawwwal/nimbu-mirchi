import { Input, Select } from "@/components/ui/field"
import { INDIAN_STATES } from "@/data/india"
import { FieldError } from "./panel"

export interface AddressDraft {
  fullName: string
  line1: string
  line2: string
  city: string
  region: string
  postalCode: string
  country: string
  phone: string
}

export const emptyAddress: AddressDraft = { fullName: "", line1: "", line2: "", city: "", region: "", postalCode: "", country: "IN", phone: "" }

export const countryName = (code: string) => (code === "IN" ? "India" : code)

export function validateAddress(a: AddressDraft) {
  const errors: Partial<Record<keyof AddressDraft, string>> = {}
  if (!a.fullName.trim()) errors.fullName = "Enter a full name."
  if (!a.line1.trim()) errors.line1 = "Enter a house number and street."
  if (!a.city.trim()) errors.city = "Enter a city."
  if (!a.region) errors.region = "Choose a state or union territory."
  if (!/^[1-9][0-9]{5}$/.test(a.postalCode.trim())) errors.postalCode = "Enter a 6-digit PIN code."
  const phone = a.phone.replace(/[\s-]/g, "").replace(/^(\+91|0)/, "")
  if (phone && !/^[6-9][0-9]{9}$/.test(phone)) errors.phone = "Enter a 10-digit mobile number."
  return errors
}

export function addressPayload(a: AddressDraft) {
  return {
    fullName: a.fullName.trim(),
    line1: a.line1.trim(),
    line2: a.line2.trim() || null,
    city: a.city.trim(),
    region: a.region.trim(),
    postalCode: a.postalCode.trim(),
    country: a.country,
    phone: a.phone.trim() || null,
  }
}

export function AddressForm({
  value,
  onChange,
  errors = {},
  idPrefix = "addr",
}: {
  value: AddressDraft
  onChange: (next: AddressDraft) => void
  errors?: Partial<Record<keyof AddressDraft, string>>
  idPrefix?: string
}) {
  const set = (k: keyof AddressDraft) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value })
  const label = "mb-1.5 block text-sm font-medium"
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-name`} className={label}>Full name</label>
        <Input id={`${idPrefix}-name`} name="name" autoComplete="shipping name" value={value.fullName} onChange={set("fullName")} aria-invalid={!!errors.fullName} />
        <FieldError>{errors.fullName}</FieldError>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-line1`} className={label}>Flat, house no., building, street</label>
        <Input id={`${idPrefix}-line1`} name="address-line1" autoComplete="shipping address-line1" value={value.line1} onChange={set("line1")} aria-invalid={!!errors.line1} />
        <FieldError>{errors.line1}</FieldError>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-line2`} className={label}>Area, landmark <span className="font-normal text-ink-3">(optional)</span></label>
        <Input id={`${idPrefix}-line2`} name="address-line2" autoComplete="shipping address-line2" value={value.line2} onChange={set("line2")} />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-city`} className={label}>City</label>
        <Input id={`${idPrefix}-city`} name="city" autoComplete="shipping address-level2" value={value.city} onChange={set("city")} aria-invalid={!!errors.city} />
        <FieldError>{errors.city}</FieldError>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-region`} className={label}>State</label>
        <Select className="block w-full" id={`${idPrefix}-region`} name="region" autoComplete="shipping address-level1" value={value.region} onChange={set("region")} aria-invalid={!!errors.region}>
          <option value="" disabled>Choose a state</option>
          {INDIAN_STATES.map((name) => (
            <option key={name} value={name}>{name}</option>
          ))}
        </Select>
        <FieldError>{errors.region}</FieldError>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-zip`} className={label}>PIN code</label>
        <Input id={`${idPrefix}-zip`} name="postal-code" inputMode="numeric" maxLength={6} autoComplete="shipping postal-code" value={value.postalCode} onChange={set("postalCode")} aria-invalid={!!errors.postalCode} />
        <FieldError>{errors.postalCode}</FieldError>
      </div>
      <div>
        <span className={label}>Country</span>
        <p className="flex h-11 items-center text-[0.9375rem] text-ink-2">India</p>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${idPrefix}-phone`} className={label}>Mobile number <span className="font-normal text-ink-3">(optional, for delivery updates)</span></label>
        <Input id={`${idPrefix}-phone`} name="tel" type="tel" inputMode="tel" placeholder="+91" autoComplete="shipping tel" value={value.phone} onChange={set("phone")} aria-invalid={!!errors.phone} />
        <FieldError>{errors.phone}</FieldError>
      </div>
    </div>
  )
}
