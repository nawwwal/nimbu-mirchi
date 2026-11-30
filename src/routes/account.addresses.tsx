import { useState } from "react"
import { createFileRoute } from "@tanstack/react-router"
import { PlusIcon } from "@phosphor-icons/react"
import { addAddress, deleteAddress, listAddresses, setDefaultAddress } from "@/server/fns/account"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog } from "@/components/ui/dialog"
import { useToast } from "@/components/ui/toast"
import { AddressForm, addressPayload, emptyAddress, validateAddress, type AddressDraft, countryName } from "@/components/commerce/address-form"
import { FormError } from "@/components/commerce/panel"
import { errMsg } from "@/components/commerce/format"
import { AccountHeading, Empty } from "@/components/account/parts"
import { pageHead } from "@/components/seo"

export const Route = createFileRoute("/account/addresses")({
  loader: () => listAddresses(),
  head: () => pageHead({ title: "Addresses", description: "Manage your saved delivery addresses." }),
  component: Addresses,
})

function Addresses() {
  const initial = Route.useLoaderData()
  const { user } = Route.useRouteContext()
  const toast = useToast()
  const [list, setList] = useState(initial)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<AddressDraft>({ ...emptyAddress, fullName: user.name })
  const [errors, setErrors] = useState<ReturnType<typeof validateAddress>>({})
  const [makeDefault, setMakeDefault] = useState(false)
  const [error, setError] = useState<string>()
  const [pending, setPending] = useState(false)

  const reload = async () => setList(await listAddresses())

  async function save() {
    const errs = validateAddress(draft)
    setErrors(errs)
    if (Object.keys(errs).length) return
    setPending(true)
    setError(undefined)
    try {
      await addAddress({ data: { ...addressPayload(draft), isDefault: makeDefault } })
      await reload()
      setOpen(false)
      setDraft({ ...emptyAddress, fullName: user.name })
      setMakeDefault(false)
      toast("Address saved.")
    } catch (e) {
      setError(errMsg(e))
    }
    setPending(false)
  }

  async function act(fn: () => Promise<unknown>, message: string) {
    try {
      await fn()
      await reload()
      toast(message)
    } catch (e) {
      toast(errMsg(e), "error")
    }
  }

  return (
    <div>
      <AccountHeading
        title="Addresses"
        intro="Saved addresses are ready to pick at checkout."
        action={<Button onClick={() => setOpen(true)}><PlusIcon size={16} /> Add address</Button>}
      />
      {list.length ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {list.map((a) => (
            <li key={a.id} className="flex flex-col rounded-3xl bg-card p-6 shadow-[var(--shadow-card)]">
              <div className="flex items-start justify-between gap-3">
                <p className="font-medium">{a.fullName}</p>
                {a.isDefault ? <Badge tone="moss">Default</Badge> : null}
              </div>
              <address className="mt-2 text-[0.9375rem] leading-relaxed text-ink-2 not-italic">
                {a.line1}
                {a.line2 ? <><br />{a.line2}</> : null}
                <br />
                {a.city}, {a.region} {a.postalCode}
                <br />
                {countryName(a.country)}
                {a.phone ? <><br />{a.phone}</> : null}
              </address>
              <div className="mt-5 flex flex-wrap gap-2 pt-1">
                {!a.isDefault ? (
                  <Button size="sm" variant="secondary" onClick={() => act(() => setDefaultAddress({ data: { id: a.id } }), "Default address updated.")}>Make default</Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => act(() => deleteAddress({ data: { id: a.id } }), "Address removed.")}>Remove</Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title="No saved addresses" body="Add an address now, or save one the next time you check out." action={<Button onClick={() => setOpen(true)}>Add address</Button>} />
      )}

      <Dialog open={open} onClose={() => setOpen(false)} title="Add an address" className="max-w-xl">
        <div className="space-y-5">
          <FormError>{error}</FormError>
          <AddressForm value={draft} onChange={setDraft} errors={errors} idPrefix="new" />
          <Checkbox checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)}>Use as my default address</Checkbox>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending} onClick={save}>{pending ? "Saving…" : "Save address"}</Button>
          </div>
        </div>
      </Dialog>
    </div>
  )
}
