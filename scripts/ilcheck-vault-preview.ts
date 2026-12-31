import type { Plugin } from "vite";
import { VAULT_HEADERS, vaultError } from "../src/lib/ilcheck-vault-api.ts";
import { VAULT_PATH, VAULT_REQUEST_LIMIT } from "../src/lib/ilcheck-vault-wire.ts";

// Dev only. Register before TanStack/grokPwaPlugin; production Nitro discovers
// server/middleware/ilcheck-vault.ts under the existing serverDir setting.
export function ilcheckVaultPlugin(): Plugin {
  return {
    name: "ilcheck:vault-v1",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        let url: URL;
        try { url = new URL(req.url ?? "/", "http://localhost:8080"); } catch { next(); return; }
        if (/^\/secure\/?$/.test(url.pathname)) {
          for (const [k,v] of Object.entries(VAULT_HEADERS)) res.setHeader(k,v);
          next(); return;
        }
        if (url.pathname !== VAULT_PATH) { next(); return; }
        const send = async (r: Response) => {
          res.statusCode = r.status;
          r.headers.forEach((v,k) => res.setHeader(k,v));
          res.end(Buffer.from(await r.arrayBuffer()));
        };
        try {
          const method = req.method ?? "GET";
          const headers = new Headers();
          for (const [k,v] of Object.entries(req.headers)) {
            if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(",") : v);
          }
          if (method !== "POST") { await send(vaultError(405, "METHOD")); return; }
          if (headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
            await send(vaultError(415, "JSON_REQUIRED")); return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          for await (const chunk of req.iterator({ destroyOnReturn: false })) {
            const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            size += b.length;
            if (size > VAULT_REQUEST_LIMIT) {
              await send(vaultError(400, "BAD_REQUEST"));
              req.resume();
              return;
            }
            chunks.push(b);
          }
          const request = new Request(url, { method, headers, body: new Uint8Array(Buffer.concat(chunks)) });
          const mod = await server.ssrLoadModule("/src/lib/ilcheck-vault-endpoint.ts") as {
            ilcheckVaultEndpoint(req: Request): Promise<Response>;
          };
          await send(await mod.ilcheckVaultEndpoint(request));
        } catch { if (!res.headersSent) await send(vaultError(503, "UNAVAILABLE")); }
      });
    },
  };
}
