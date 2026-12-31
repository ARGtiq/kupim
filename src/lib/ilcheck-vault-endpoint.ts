import { getSql } from "./db";
import { handleVaultApi } from "./ilcheck-vault-api.ts";
import { makeVaultStore } from "./ilcheck-vault-store.ts";

// Lazy DB adapter: ping is independent of database connectivity.
export function ilcheckVaultEndpoint(req: Request): Promise<Response> {
  return handleVaultApi(req, {
    get: async (key) => makeVaultStore(await getSql()).get(key),
    create: async (key, op) => makeVaultStore(await getSql()).create(key, op),
    append: async (key, op) => makeVaultStore(await getSql()).append(key, op),
  });
}
