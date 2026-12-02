import { Link, useLocation, useRouter, type ErrorComponentProps } from "@tanstack/react-router"
import { Container } from "@/components/ui/container"
import { Button, buttonClass } from "@/components/ui/button"
import { errMsg } from "@/components/commerce/format"
import { forgetUser } from "@/components/layout/viewer"
import { ShopError } from "@/server/shop/errors"


export function RouteError({ error, reset }: ErrorComponentProps) {
  const href = useLocation({ select: (l) => l.href })
  const router = useRouter()

  if (error instanceof ShopError && error.code === "unauthorized")
    return (
      <Container className="py-24 text-center">
        <h1 className="font-display text-4xl">You&rsquo;ve been signed out</h1>
        <p className="mx-auto mt-3 max-w-md text-ink-2">Your sign-in ended. Sign in again and we&rsquo;ll bring you straight back here.</p>
        <Link to="/signin" search={{ redirect: href }} onClick={forgetUser} className={buttonClass({ size: "lg", className: "mt-8" })}>
          Sign in
        </Link>
      </Container>
    )

  return (
    <Container className="py-24 text-center">
      <h1 className="font-display text-4xl">This page didn&rsquo;t load</h1>
      <p className="mx-auto mt-3 max-w-md text-ink-2">{errMsg(error)}</p>
      <Button
        size="lg"
        className="mt-8"
        onClick={() => {
          reset()
          void router.invalidate()
        }}
      >
        Try again
      </Button>
    </Container>
  )
}
