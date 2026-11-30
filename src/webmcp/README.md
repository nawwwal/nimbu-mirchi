# WebMCP door (in-page tools)

Spec summary (researched 2026-11-29):

1. WebMCP is a W3C Web Machine Learning CG draft (first published 2026-02-10): a page registers JS tools that a browser-side agent can call in the user's own tab. Repo: https://github.com/webmachinelearning/webmcp
2. Entry point is now `document.modelContext` (per-document). The early `navigator.modelContext` was deprecated in Chrome 150; `register.ts` prefers `document` and falls back to `navigator`. https://dev.to/jangwook_kim_e31e7291ad98/webmcps-origin-trial-providecontext-is-already-gone-54j8 (secondary source)
3. `provideContext()` and `clearContext()` are gone; tools are added one at a time with `registerTool(tool, { signal })`. A duplicate name throws. There is no `unregisterTool`: abort the `AbortSignal` passed at registration (we also call `unregisterTool` if an older build has it).
4. Tool shape: `{ name, description, inputSchema (JSON Schema), outputSchema? (Chrome 159+), annotations?, execute(input, { signal }) }`. Return a JSON-serialisable value; MCP-style `{ content: [{ type: "text", text }] }` is what we return (with `isError` on failure).
5. Annotations (default false): `readOnlyHint`, `untrustedContentHint`, `consequentialHint` (agents may require confirmation), `debugging` (Chrome 156+).
6. Chrome: flag `chrome://flags/#enable-webmcp-testing` in 146; origin trial from Chrome 149 (through 156), shipping targeted at 157. https://developer.chrome.com/docs/ai/webmcp/imperative-api and the Intent to Experiment at https://groups.google.com/a/chromium.org/g/blink-dev/c/gmYffo5WOE8
7. Agents call `document.modelContext.getTools()` / `executeTool(tool, input)`; a `toolchange` event fires on changes. Cross-origin exposure needs `exposedTo` and iframes need `allow="tools"`; we register for our own origin only.
8. `client.requestUserInteraction(cb)` is NOT in the current Chrome docs or README (user elicitation is an open issue, #50/#165). Earlier drafts had it on the second `execute` argument; we use it when present and otherwise show our own dialog.
9. Declarative HTML (`toolname` / `tooldescription` on `<form>`) is explicitly "not part of the specification at this time"; no attributes are defined, so none are used.
10. The spec is moving fast. Treat every detail above as of 2026-11-29 and re-check https://github.com/webmachinelearning/webmcp before relying on it.

## Files

- `tools.ts` – builds the tool list from `src/server/agent/tool-specs.ts` (shared with the MCP server) plus the WebMCP-only `get_current_page` and `navigate`.
- `register.ts` – feature-detects the API, registers tools, handlers call `/api/v1` with `credentials: "include"` and `X-Nimbu-Via: webmcp`.
- `confirm.ts` – tiny store for the purchase confirmation dialog.
- `WebMcpTools.tsx` – mounted once in `__root.tsx`; registers on mount, re-registers when the customer signs in or out, renders the confirm dialog.

Checkout always pays from the wallet and asks the person first (via `client.requestUserInteraction` when offered, otherwise directly).
