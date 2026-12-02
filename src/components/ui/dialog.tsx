import { useEffect, useRef, type ReactNode } from "react"
import { XIcon } from "@phosphor-icons/react"
import { cn } from "./cn"

/** Modal built on the native <dialog>: focus trap, Escape and inert background come for free. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children: ReactNode
  className?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={() => open && onClose()}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="dialog-title"
      className={cn(
        "dialog m-auto max-h-[90svh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl bg-paper p-0 text-ink shadow-[var(--shadow-pop)] backdrop:bg-ink/40 backdrop:backdrop-blur-[2px]",
        className,
      )}
    >
      {open ? (
        <div className="p-6 sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 id="dialog-title" className="font-display text-2xl leading-tight">{title}</h2>
              {description ? <p className="mt-1.5 text-sm text-ink-2">{description}</p> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="relative -mt-1 -mr-2 grid size-10 shrink-0 place-items-center rounded-full text-ink-2 transition-[background-color,transform] duration-150 ease-[var(--ease-out)] hover:bg-paper-2 active:scale-[0.96]"
            >
              <XIcon size={18} />
            </button>
          </div>
          <div className="mt-5">{children}</div>
        </div>
      ) : null}
    </dialog>
  )
}
