import { bindings, defineConfig } from "cf/config"

export default defineConfig({
  accountId: "f2b90e2d7cfc8a4a0095e8b88db23dc1",
  worker: {
    name: "nimbu-mirchi",
    compatibilityDate: "2026-09-01",
    compatibilityFlags: ["nodejs_compat"],
    entrypoint: "src/server.ts",
    observability: {
      enabled: true,
    },
    placement: { region: "aws:ap-northeast-1" },
    env: {
      DB: bindings.d1({
        name: "nimbu-mirchi-db",
        id: "0bd336f3-0a64-4b37-a800-f06fa6edff4f",
      }),
      OAUTH_KV: bindings.kv({ id: "884f222c263849cdba9bfc2ea041818d" }),
      RAZORPAY_KEY_ID: bindings.secret(),
      RAZORPAY_KEY_SECRET: bindings.secret(),
      VISITS_KEY: bindings.secret(),
    },
  },
})
