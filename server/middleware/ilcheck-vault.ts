import { ilcheckVaultEndpoint } from "../../src/lib/ilcheck-vault-endpoint";
import { VAULT_HEADERS } from "../../src/lib/ilcheck-vault-api";
import { VAULT_PATH } from "../../src/lib/ilcheck-vault-wire";

interface ApiEvent { url: URL; req: Request }
export default async function ilcheckVaultMiddleware(event: ApiEvent, next: () => unknown | Promise<unknown>) {
  if (event.url.pathname === VAULT_PATH) return ilcheckVaultEndpoint(event.req);
  if (!/^\/secure\/?$/.test(event.url.pathname)) return next();
  const result = await next();
  if (!(result instanceof Response)) return result;
  const headers = new Headers(result.headers);
  for (const [k,v] of Object.entries(VAULT_HEADERS)) headers.set(k,v);
  return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
}
