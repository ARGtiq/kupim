// Browser-only cryptography/model. Never import into the API/store.
import {
  exact, record, isId, isCanonicalBase64, envelope, parseHistory, sameEnvelope,
  VAULT_SHARE_ORIGIN, type LogEntry, type Envelope,
} from "./ilcheck-vault-wire.ts";

export type Kind = "shop" | "tasks";
export const VAULT_UNITS = ["", "шт", "кг", "г", "л", "мл", "уп"] as const;
export type Unit = typeof VAULT_UNITS[number];
export type ItemFields = { name: string; qty: string; unit: Unit; aisle: string };
export type VaultItem = ItemFields & { itemId: string; checked: boolean };
export type VaultOperation =
  | { type: "create"; title: string; kind: Kind }
  | { type: "rename"; title: string }
  | ({ type: "add" } & VaultItem)
  | ({ type: "edit"; itemId: string } & ItemFields)
  | { type: "check"; itemId: string; checked: boolean }
  | { type: "remove"; itemId: string };
export type VaultState = { title: string; kind: Kind; items: VaultItem[] };
export type Secret = { id: string; encodedKey: string; cryptoKey: CryptoKey };
const error = (code = "INVALID_OPERATION"): never => { throw new Error(code); };
const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export function normalizeName(value: string): string {
  const name = value.replace(/[\u0009-\u000d\u0020\u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+/gu, " ")
    .replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, "");
  if (name.length < 1 || name.length > 80 || /[\u0000-\u001f\u007f-\u009f\ud800-\udfff]/u.test(name)) error();
  return name;
}
export function normalizeQty(value: string): string {
  const s = value.trim().replace(",", ".");
  if (!s) return "";
  // Inputs may contain zero padding, but encrypted JSON is canonical.
  if (!/^\d{1,3}(?:\.\d)?$/.test(s) || Number(s) < 0.1 || Number(s) > 999.9) return error();
  return String(Number(s));
}
function title(value: unknown): string {
  return typeof value === "string" && normalizeName(value) === value ? value : error();
}
function qty(value: unknown): string {
  return typeof value === "string" && normalizeQty(value) === value ? value : error();
}
function fields(o: Record<string, unknown>, kind?: Kind): ItemFields {
  if (typeof o.unit !== "string" || !(VAULT_UNITS as readonly string[]).includes(o.unit) ||
      typeof o.aisle !== "string" || !o.aisle.length || o.aisle.length > 80 || /[^A-Za-z0-9_:-]/.test(o.aisle)) return error();
  const result = { name: title(o.name), qty: qty(o.qty), unit: o.unit as Unit, aisle: o.aisle };
  if (kind === "tasks" && (result.qty || result.unit || result.aisle !== "other")) return error();
  return result;
}
export function parseOperation(raw: unknown, kind?: Kind): VaultOperation {
  if (!record(raw)) return error();
  if (raw.type === "create" && exact(raw, ["type", "title", "kind"]) &&
      (raw.kind === "shop" || raw.kind === "tasks")) return { type: "create", title: title(raw.title), kind: raw.kind };
  if (raw.type === "rename" && exact(raw, ["type", "title"])) return { type: "rename", title: title(raw.title) };
  if (!isId(raw.itemId)) return error();
  const itemId = raw.itemId;
  if (raw.type === "add" && exact(raw, ["type", "itemId", "name", "qty", "unit", "aisle", "checked"]) &&
      typeof raw.checked === "boolean") return { type: "add", itemId, ...fields(raw, kind), checked: raw.checked };
  if (raw.type === "edit" && exact(raw, ["type", "itemId", "name", "qty", "unit", "aisle"])) {
    return { type: "edit", itemId, ...fields(raw, kind) };
  }
  if (raw.type === "check" && exact(raw, ["type", "itemId", "checked"]) && typeof raw.checked === "boolean") {
    return { type: "check", itemId, checked: raw.checked };
  }
  if (raw.type === "remove" && exact(raw, ["type", "itemId"])) return { type: "remove", itemId };
  return error();
}
export function replay(operations: unknown[]): VaultState {
  if (!operations.length) return error("INVALID_LOG");
  const first = parseOperation(operations[0]);
  if (first.type !== "create") return error("INVALID_LOG");
  const items = new Map<string, VaultItem>();
  const seen = new Set<string>();
  let title = first.title;
  for (const raw of operations.slice(1)) {
    const op = parseOperation(raw, first.kind);
    if (op.type === "create") return error("INVALID_LOG");
    if (op.type === "rename") { title = op.title; continue; }
    const current = items.get(op.itemId);
    if (op.type === "add") {
      if (seen.has(op.itemId)) continue;
      seen.add(op.itemId);
      const { type: _, ...item } = op;
      items.set(op.itemId, item);
    } else if (op.type === "remove") {
      items.delete(op.itemId);
    } else if (current && op.type === "check") {
      items.set(op.itemId, { ...current, checked: op.checked });
    } else if (current && op.type === "edit") {
      const { type: _, ...item } = op;
      items.set(op.itemId, { ...current, ...item });
    }
  }
  return { title, kind: first.kind, items: Array.from(items.values()) };
}

export function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromBase64(s: string): Uint8Array<ArrayBuffer> {
  if (!isCanonicalBase64(s, 1, 2048)) return error("INVALID_ENCODING");
  const decoded = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(decoded, (ch) => ch.charCodeAt(0));
}
export function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");
}
async function secret(id: string, encodedKey: string): Promise<Secret> {
  if (!isId(id) || !isCanonicalBase64(encodedKey, 43, 43)) return error("INVALID_LINK");
  const cryptoKey = await crypto.subtle.importKey("raw", fromBase64(encodedKey), "AES-GCM", false, ["encrypt", "decrypt"]);
  return { id, encodedKey, cryptoKey };
}
export function createSecret(): Promise<Secret> {
  return secret(randomId(), toBase64(crypto.getRandomValues(new Uint8Array(32))));
}
export function openShareLink(link: string): Promise<Secret> {
  // Strict canonical URL. No alternate domains, ports, percent escapes or queries.
  const match = /^https:\/\/kupim\.grok\.me\/secure#id=([0-9a-f]{32})&k=([A-Za-z0-9_-]{43})$/.exec(link);
  if (!match || match[0] !== link) return Promise.reject(Error("INVALID_LINK"));
  return secret(match[1], match[2]);
}
export function shareLink(s: Secret): string {
  return VAULT_SHARE_ORIGIN + "/secure#id=" + s.id + "&k=" + s.encodedKey;
}
function aad(id: string, opId: string) { return utf8.encode("ILcheck:vault:1:" + id + ":" + opId); }

export async function encryptOperation(s: Secret, raw: VaultOperation): Promise<Envelope> {
  const op = parseOperation(raw);
  const opId = randomId(), nonce = crypto.getRandomValues(new Uint8Array(12));
  const result = await crypto.subtle.encrypt({
    name: "AES-GCM", iv: nonce, additionalData: aad(s.id, opId), tagLength: 128,
  }, s.cryptoKey, utf8.encode(JSON.stringify(op)));
  const out = { opId, nonce: toBase64(nonce), cipher: toBase64(new Uint8Array(result)) };
  if (!envelope(out)) return error();
  return out;
}
export async function decryptOperation(s: Secret, entry: Envelope): Promise<VaultOperation> {
  if (!envelope(entry)) return error("INVALID_LOG");
  let value: ArrayBuffer;
  try {
    value = await crypto.subtle.decrypt({
      name: "AES-GCM", iv: fromBase64(entry.nonce), additionalData: aad(s.id, entry.opId), tagLength: 128,
    }, s.cryptoKey, fromBase64(entry.cipher));
  } catch { return error("AUTH_FAILED"); }
  try { return parseOperation(JSON.parse(utf8Decoder.decode(value))); }
  catch { return error("INVALID_LOG"); }
}
export async function verifyHistory(s: Secret, raw: unknown, known: LogEntry[]): Promise<{ history: LogEntry[]; state: VaultState }> {
  const history = parseHistory(raw);
  if (history.length < known.length ||
      known.some((entry, i) => entry.seq !== history[i].seq || !sameEnvelope(entry, history[i]))) {
    return error("HISTORY_CHANGED");
  }
  // Validate all entries before committing any new state.
  const ops = await Promise.all(history.map((entry) => decryptOperation(s, entry)));
  return { history, state: replay(ops) };
}
