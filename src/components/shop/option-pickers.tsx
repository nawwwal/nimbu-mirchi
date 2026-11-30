import type { ProductOption, Variant } from "@/data/catalog"
import { cn } from "@/components/ui/cn"

const swatchColors: Record<string, string> = {
  blue: "#5b7a96", indigo: "#3d4a6b", navy: "#2b3a55", sand: "#d8c6a5", moss: "#6f7d55", sage: "#9aa88a", olive: "#6b6b3a",
  white: "#f4f1ea", cream: "#ece3d0", ivory: "#efe8d8", oat: "#d9cdb4", natural: "#d8c8a8", linen: "#d9ccb4", stone: "#b9b2a5",
  grey: "#a3a09a", gray: "#a3a09a", charcoal: "#3b3a38", black: "#222120", clay: "#b5694a", terracotta: "#b5694a", rust: "#9c4f2f",
  blush: "#e3c2b6", pink: "#e0b8b0", green: "#5d7550", oak: "#b88a58", walnut: "#6b4a32", brass: "#b79349", ash: "#c9c3b8", fog: "#cfcfca",
  mist: "#c8d0d0", ink: "#26292e", mustard: "#c49a3a", ochre: "#bf8f3a", honey: "#c9993f", slate: "#5d6670", sky: "#a8c0d4", amber: "#b87a35",
  red: "#a2402e", brown: "#6e4b34", tan: "#c3a57c", beige: "#d6c7ac", smoke: "#8e8b87", glass: "#d5e0df", clear: "#dfe6e4",
  yellow: "#d9a521", turmeric: "#d9a521", marigold: "#e39b2d", cobalt: "#2f4f9a", madder: "#9b3a2e", peacock: "#1f6f78", copper: "#b06a3b",
  steel: "#a9adb1", gold: "#c9a14a", silver: "#c4c6c8", teak: "#9a6b3f", polished: "#c9a54e", antique: "#8f7040", paisley: "#3f5f9a", lotus: "#e0a3b5",
}

export function swatchColor(name: string) {
  const key = name.toLowerCase()
  if (swatchColors[key]) return swatchColors[key]
  const hit = Object.keys(swatchColors).find((k) => key.includes(k))
  if (hit) return swatchColors[hit]
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 360
  return `hsl(${h} 18% 62%)`
}

export function isSwatchOption(o: ProductOption) {
  return /colou?r|finish|shade/i.test(o.name)
}

export function inStockFor(variants: Variant[], name: string, value: string) {
  return variants.some((v) => v.options[name] === value && v.stock > 0)
}

export function OptionPicker({
  option,
  selected,
  variants,
  onPick,
}: {
  option: ProductOption
  selected: string | undefined
  variants: Variant[]
  onPick: (value: string) => void
}) {
  const swatch = isSwatchOption(option)
  const selectedSoldOut = selected ? !inStockFor(variants, option.name, selected) : false
  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-sm">
        <span className="font-medium">{option.name}</span>
        <span className="text-ink-2">: {selected}</span>
        {selectedSoldOut ? <span className="ml-2 text-clay-dark">Sold out</span> : null}
      </legend>
      <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label={option.name}>
        {option.values.map((value) => {
          const available = inStockFor(variants, option.name, value)
          const active = selected === value
          if (swatch) {
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={available ? value : `${value}, sold out`}
                disabled={!available}
                title={available ? value : `${value} · Sold out`}
                onClick={() => onPick(value)}
                className={cn(
                  "relative grid size-11 place-items-center rounded-full transition-[box-shadow,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96]",
                  active ? "shadow-[0_0_0_2px_var(--color-paper),0_0_0_4px_var(--color-ink)]" : "shadow-[0_0_0_1px_var(--color-line)] hover:shadow-[0_0_0_2px_var(--color-ink-3)]",
                  !available && "cursor-not-allowed opacity-45",
                )}
              >
                <span className="img-outline block size-8 rounded-full" style={{ background: swatchColor(value) }} />
                {!available ? <span className="absolute h-px w-9 rotate-45 bg-ink-2" aria-hidden /> : null}
              </button>
            )
          }
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={!available}
              onClick={() => onPick(value)}
              className={cn(
                "flex min-h-11 min-w-14 flex-col items-center justify-center rounded-xl px-4 text-[0.9375rem] transition-[box-shadow,background-color,transform] duration-150 ease-[var(--ease-out)] active:scale-[0.96]",
                active
                  ? "bg-ink text-paper"
                  : "bg-card shadow-[inset_0_0_0_1px_var(--color-line)] hover:shadow-[inset_0_0_0_1px_var(--color-ink-3)]",
                !available && "cursor-not-allowed text-ink-3 hover:shadow-[inset_0_0_0_1px_var(--color-line)]",
              )}
            >
              <span className={cn(!available && "line-through decoration-ink-3")}>{value}</span>
              {!available ? <span className="text-[0.625rem] leading-none tracking-wide uppercase">Sold out</span> : null}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
