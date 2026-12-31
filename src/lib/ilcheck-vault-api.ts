import { parseHistory, parseRequest, VAULT_REQUEST_LIMIT, type Envelope, type LogEntry } from "./ilcheck-vault-wire.ts";

export type WriteResult = "ok" | "conflict" | "missing" | "limit";
export interface VaultStore {
  get(key: string): Promise<LogEntry[] | null>;
  create(key: string, operation: Envelope): Promise<WriteResult>;
  append(key: string, operation: Envelope): Promise<WriteResult>;
}
export const VAULT_HEADERS = {
  "cache-control": "private, no-store",
  "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
};
function reply(status: number, body: Record<string, unknown>): Response {
  return Response.json({ version: 1, ...body }, {
    status,
    headers: { ...VAULT_HEADERS, ...(status === 405 ? { allow: "POST" } : {}) },
  });
}
export function vaultError(status: number, error: string): Response {
  return reply(status, { ok: false, error });
}
async function limitedJson(req: Request): Promise<unknown> {
  const size = req.headers.get("content-length");
  if (size !== null && (!/^\d+$/.test(size) || Number(size) > VAULT_REQUEST_LIMIT)) throw Error();
  const reader = req.body?.getReader();
  if (!reader) throw Error();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0, text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > VAULT_REQUEST_LIMIT) {
        void reader.cancel().catch(() => undefined);
        throw Error();
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text);
  } finally { reader.releaseLock(); }
}
export async function handleVaultApi(req: Request, store: VaultStore): Promise<Response> {
  if (req.method !== "POST") return vaultError(405, "METHOD");
  if (req.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    return vaultError(415, "JSON_REQUIRED");
  }
  // The endpoint never accepts keys/ids in the request URL.
  if (new URL(req.url).search) return vaultError(400, "BAD_REQUEST");
  let raw: unknown;
  try { raw = await limitedJson(req); } catch { return vaultError(400, "BAD_REQUEST"); }
  const op = parseRequest(raw);
  if (!op) return vaultError(400, "BAD_REQUEST");
  try {
    if (op.action === "ping") return reply(200, { ok: true });
    if (op.action === "get") {
      const ops = await store.get(op.key);
      return ops === null ? vaultError(404, "NOT_FOUND") : reply(200, { ok: true, ops: parseHistory(ops) });
    }
    const { opId, nonce, cipher } = op;
    switch (await store[op.action](op.key, { opId, nonce, cipher })) {
      case "ok": return reply(200, { ok: true });
      case "missing": return vaultError(404, "NOT_FOUND");
      case "conflict": return vaultError(409, "CONFLICT");
      case "limit": return vaultError(409, "LIMIT");
      default: return vaultError(503, "UNAVAILABLE");
    }
  } catch {
    // No DB errors or request body in response or application logs.
    return vaultError(503, "UNAVAILABLE");
  }
}
