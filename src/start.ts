import { createStart } from "@tanstack/react-start"
import { createSerializationAdapter } from "@tanstack/react-router"
import { ShopError, type ShopErrorCode } from "@/server/shop/errors"

const shopErrorAdapter = createSerializationAdapter({
  key: "shop-error",
  test: (v) => v instanceof ShopError,
  toSerializable: (e) => ({ code: e.code, message: e.message }),
  fromSerializable: (v: { code: ShopErrorCode; message: string }) => new ShopError(v.code, v.message),
})

export const startInstance = createStart(() => ({ serializationAdapters: [shopErrorAdapter] }))
