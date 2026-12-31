// Shared opaque wire format. No decryption or client key handling on the server.
export const VAULT_PATH = "/api/ilcheck/vault/v1";
export const VAULT_LIMIT = 1500;
export const VAULT_REQUEST_LIMIT = 4096;
export const VAULT_RESPONSE_LIMIT = 3_400_000;
export const VAULT_SHARE_ORIGIN = "https://kupim.grok.me";
export const ID_RE = /^[0-9a-f]{32}$/;
export type JsonRecord = Record<string, unknown>;
export type Envelope = { opId: string; nonce: string; cipher: string };
export type LogEntry = Envelope & { seq: number };
export type Mutation = Envelope & { action: "create" | "append"; key: string };
export type VaultRequest = { action: "ping" } | { action: "get"; key: string } | Mutation;

export function record(o: unknown): o is JsonRecord {
  return typeof o === "object" && o !== null && !Array.isArray(o);
}
export function exact(o: JsonRecord, fields: string[]): boolean {
  return Object.keys(o).length === fields.length && fields.every((f) => Object.hasOwn(o, f));
}
export function isId(o: unknown): o is string {
  return typeof o === "string" && o.length === 32 && ID_RE.test(o);
}
// Base64url without padding; check unused bits as well as alphabet and length.
export function isCanonicalBase64(o: unknown, min: number, max: number): o is string {
  if (typeof o !== "string" || o.length < min || o.length > max || /[^A-Za-z0-9_-]/.test(o)) return false;
  const rem = o.length % 4;
  const index = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".indexOf(o.at(-1)!);
  return rem !== 1 && (rem !== 2 || (index & 15) === 0) && (rem !== 3 || (index & 3) === 0);
}
export function envelope(o: JsonRecord): o is JsonRecord & Envelope {
  return isId(o.opId) && isCanonicalBase64(o.nonce, 16, 16) && isCanonicalBase64(o.cipher, 22, 2048);
}
export function parseRequest(o: unknown): VaultRequest | null {
  if (!record(o)) return null;
  if (o.action === "ping" && exact(o, ["action"])) return { action: "ping" };
  if (!isId(o.key)) return null;
  if (o.action === "get" && exact(o, ["action", "key"])) return { action: "get", key: o.key };
  if ((o.action === "create" || o.action === "append") &&
      exact(o, ["action", "key", "opId", "nonce", "cipher"]) && envelope(o)) {
    return { action: o.action, key: o.key, opId: o.opId, nonce: o.nonce, cipher: o.cipher };
  }
  return null;
}

export function sameEnvelope(a: Envelope, b: Envelope): boolean {
  return a.opId === b.opId && a.nonce === b.nonce && a.cipher === b.cipher;
}
export function parseHistory(o: unknown): LogEntry[] {
  if (!Array.isArray(o) || o.length < 1 || o.length > VAULT_LIMIT) throw new Error("INVALID_LOG");
  const seen = new Set<string>();
  return o.map((row, i) => {
    if (!record(row) || !exact(row, ["seq", "opId", "nonce", "cipher"]) ||
        row.seq !== i + 1 || !envelope(row) || seen.has(row.opId)) throw new Error("INVALID_LOG");
    seen.add(row.opId);
    return { seq: i + 1, opId: row.opId, nonce: row.nonce, cipher: row.cipher };
  });
}
