import { getSql } from "./db";
import { handleApi } from "./ilcheck-api";
import { makeStore } from "./ilcheck-store";

// Lazy adapter lets ping work before connecting, but never returns false success
// for real data requests (DB exceptions become sanitized 503 in handleApi).
export function ilcheckEndpoint(req: Request): Promise<Response> {
  return handleApi(req, {
    get: async (key) => makeStore(await getSql()).get(key),
    create: async (...args) => makeStore(await getSql()).create(...args),
    apply: async (...args) => makeStore(await getSql()).apply(...args),
  });
}
